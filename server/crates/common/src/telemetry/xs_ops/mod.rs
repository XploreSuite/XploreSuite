/*
 * SPDX-FileCopyrightText: 2026 XploreSuite contributors
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

//! XploreSuite admin dashboard and live tracing (server side).
//!
//! One trace subscriber (`xs-ops`) counts the events the dashboard charts and
//! keeps the newest events for the live-tracing view; a sampler task takes a
//! sample every 10 s (counters, connection gauges, queue, host stats), keeps
//! bounded in-memory rings and stores one merged sample per minute in the data
//! store, so other nodes and restarts see it. The HTTP routes are in
//! `crates/http/src/api/xs_ops.rs`; the API is described in `docs/dashboard.md`.

pub mod events;
pub mod sysstat;

use crate::{BuildServer, Inner, Server};
use parking_lot::Mutex;
use serde_json::{Map, Value as Json, json};
use std::{
    sync::{
        Arc, OnceLock,
        atomic::{AtomicU64, AtomicUsize, Ordering},
    },
    time::Duration,
};
use store::{
    IterateParams, Subspace,
    write::{AnyClass, AnyKey, BatchBuilder, ValueClass, key::CounterKind, now},
};
use tokio::sync::broadcast;
use trc::{
    Collector, EventType, MetricType,
    ipc::subscriber::{EventBatch, Interests, SubscriberBuilder},
};
use xs_telemetry::{
    METRICS, Ring, Sample,
    catalog::{Kind, METRIC_COUNT},
    sample::{
        KEY_PREFIX_NODE, KEY_PREFIX_SAMPLE, decode_node, encode_node, node_key, parse_node_key,
        parse_sample_key, sample_key,
    },
    series::{self, Range},
    trace::{Filter, FlatEvent},
};

/// Trace subscriber id; `Telemetry::update` keeps it when tracers are reloaded.
pub const SUBSCRIBER_ID: &str = "xs-ops";

pub const SAMPLE_SECS: u64 = 10;
pub const PERSIST_SECS: u64 = 60;
pub const RETENTION_DAYS: u64 = 7;
const RETENTION_SECS: u64 = RETENTION_DAYS * 86_400;
const FAST_CAPACITY: usize = (3600 / SAMPLE_SECS) as usize;
const SLOW_CAPACITY: usize = (RETENTION_SECS / PERSIST_SECS) as usize + 60;
pub const EVENT_BUFFER: usize = 2000;
pub const MAX_LIVE_SESSIONS: usize = 8;
pub const MAX_SESSION_SECS: u64 = 3600;
const LIVE_CHANNEL: usize = 1024;
const NODE_ACTIVE_SECS: u64 = 600;
const QUEUE_EVERY: u64 = 30;
const STORAGE_EVERY: u64 = 600;
/// After mail is stored the storage sum is redone sooner, but at most this often.
const STORAGE_AFTER_MAIL: u64 = 30;
const PURGE_EVERY: u64 = 3600;
/// Upper bound on quota counters summed per storage sample.
const MAX_QUOTA_ACCOUNTS: usize = 1_000_000;

pub struct OpsState {
    pub node_id: u64,
    pub hostname: String,
    pub started_at: u64,
    counters: [AtomicU64; METRIC_COUNT],
    fast: Mutex<Ring<Sample>>,
    slow: Mutex<Ring<Sample>>,
    events: Mutex<Ring<Arc<FlatEvent>>>,
    next_event_id: AtomicU64,
    live: broadcast::Sender<Arc<FlatEvent>>,
    live_sessions: AtomicUsize,
}

static STATE: OnceLock<Arc<OpsState>> = OnceLock::new();

/// The running state, once the services are spawned.
pub fn state() -> Option<&'static Arc<OpsState>> {
    STATE.get()
}

/// Events the subscriber needs (see [`events::wanted`]).
pub fn interests() -> Interests {
    let mut interests = Interests::default();
    for typ in EventType::variants() {
        if events::wanted(*typ) {
            interests.set(*typ);
        }
    }
    interests
}

/// Starts the subscriber and the sampler. Called once when the services start.
pub fn spawn(inner: Arc<Inner>) {
    let server = inner.build_server();
    let state = STATE
        .get_or_init(|| {
            Arc::new(OpsState {
                node_id: server.core.network.node_id,
                hostname: server.core.network.server_name.clone(),
                started_at: now(),
                counters: std::array::from_fn(|_| AtomicU64::new(0)),
                fast: Mutex::new(Ring::new(FAST_CAPACITY)),
                slow: Mutex::new(Ring::new(SLOW_CAPACITY)),
                events: Mutex::new(Ring::new(EVENT_BUFFER)),
                next_event_id: AtomicU64::new(1),
                live: broadcast::channel(LIVE_CHANNEL).0,
                live_sessions: AtomicUsize::new(0),
            })
        })
        .clone();

    let (_, rx, _) = SubscriberBuilder::new(SUBSCRIBER_ID.to_string())
        .with_interests(interests())
        .with_lossy(true)
        .register();
    Collector::union_interests(interests());

    tokio::spawn(event_loop(state.clone(), rx));
    tokio::spawn(sampler(inner, state));
}

async fn event_loop(state: Arc<OpsState>, mut rx: tokio::sync::mpsc::Receiver<EventBatch>) {
    let mut counted = Vec::with_capacity(2);
    while let Some(batch) = rx.recv().await {
        for event in batch {
            events::counters_for(&event, &mut counted);
            for index in &counted {
                state.counters[*index].fetch_add(1, Ordering::Relaxed);
            }
            let id = state.next_event_id.fetch_add(1, Ordering::Relaxed);
            let flat = Arc::new(events::flatten(&event, id, state.node_id));
            state.events.lock().push(flat.clone());
            // no receivers is fine
            let _ = state.live.send(flat);
        }
    }
}

fn connection_gauge(id: &str) -> Option<MetricType> {
    Some(match id {
        "conn.smtp" => MetricType::SmtpActiveConnections,
        "conn.imap" => MetricType::ImapActiveConnections,
        "conn.pop3" => MetricType::Pop3ActiveConnections,
        "conn.http" => MetricType::HttpActiveConnections,
        "conn.sieve" => MetricType::SieveActiveConnections,
        "conn.smtp_out" => MetricType::DeliveryActiveConnections,
        _ => return None,
    })
}

fn set(sample: &mut Sample, id: &str, value: Option<f64>) {
    if let Some(i) = xs_telemetry::metric_index(id) {
        sample.values[i] = value.filter(|v| v.is_finite());
    }
}

async fn sampler(inner: Arc<Inner>, state: Arc<OpsState>) {
    {
        let server = inner.build_server();
        if let Err(err) = load_history(&server, &state).await {
            trc::error!(err.details("XploreSuite dashboard: could not load stored samples"));
        }
    }

    let data_dir = sysstat::data_dir();
    let mut cpu = sysstat::CpuMeter::default();
    let mut tick = tokio::time::interval(Duration::from_secs(SAMPLE_SECS));
    tick.set_missed_tick_behavior(tokio::time::MissedTickBehavior::Delay);
    let mut queue_size = None;
    let mut storage_used = None;
    let (mut next_queue, mut next_storage, mut next_purge) = (0, 0, now() + PERSIST_SECS);
    let mut last_storage = 0;
    let mut next_persist = (now() / PERSIST_SECS + 1) * PERSIST_SECS;
    let mut last_persist = now();

    loop {
        tick.tick().await;
        let now = now();
        let server = inner.build_server();
        let mut sample = Sample::empty(now, state.node_id, SAMPLE_SECS as u32);

        for (i, metric) in METRICS.iter().enumerate() {
            if metric.kind == Kind::Counter {
                sample.values[i] = Some(state.counters[i].swap(0, Ordering::Relaxed) as f64);
            } else if let Some(metric_type) = connection_gauge(metric.id) {
                sample.values[i] = Some(Collector::read_metric(metric_type));
            }
        }

        if now >= next_queue {
            next_queue = now + QUEUE_EVERY;
            queue_size = server.total_queued_messages().await.ok().map(|n| n as f64);
        }
        set(&mut sample, "queue.size", queue_size);

        // every STORAGE_EVERY, and STORAGE_AFTER_MAIL after a sample in which mail was stored, so
        // the reading follows new mail within about half a minute instead of up to ten
        let stored = ["mail.delivered.local", "mail.submitted"]
            .iter()
            .filter_map(|id| xs_telemetry::metric_index(id))
            .any(|i| sample.values[i].is_some_and(|v| v > 0.0));
        if stored {
            next_storage = next_storage.min(last_storage + STORAGE_AFTER_MAIL);
        }
        if now >= next_storage {
            last_storage = now;
            next_storage = now + STORAGE_EVERY;
            match total_quota_used(&server).await {
                Ok(used) => storage_used = Some(used as f64),
                Err(err) => {
                    trc::error!(err.details("XploreSuite dashboard: could not sum storage use"));
                }
            }
        }
        set(&mut sample, "storage.used", storage_used);

        set(&mut sample, "sys.cpu", cpu.sample());
        set(&mut sample, "sys.load1", sysstat::load1());
        set(&mut sample, "sys.mem.rss", sysstat::process_rss().map(|v| v as f64));
        set(
            &mut sample,
            "sys.mem.total",
            utils::memory::available_memory().map(|v| v as f64),
        );
        if let Some((total, free)) = data_dir.as_deref().and_then(sysstat::disk_space) {
            set(&mut sample, "sys.disk.total", Some(total as f64));
            set(&mut sample, "sys.disk.free", Some(free as f64));
        }

        state.fast.lock().push(sample);

        if now >= next_persist {
            next_persist = (now / PERSIST_SECS + 1) * PERSIST_SECS;
            let merged = {
                let fast = state.fast.lock();
                Sample::merge(fast.iter().filter(|s| s.ts > last_persist))
            };
            last_persist = now;
            if let Some(mut merged) = merged {
                merged.ts = now;
                state.slow.lock().push(merged.clone());
                if let Err(err) = persist(&server, &state, &merged).await {
                    trc::error!(err.details("XploreSuite dashboard: could not store a sample"));
                }
            }
        }

        if now >= next_purge {
            next_purge = now + PURGE_EVERY;
            if let Err(err) = purge(&server, now).await {
                trc::error!(err.details("XploreSuite dashboard: could not purge old samples"));
            }
        }
    }
}

fn any_key(key: Vec<u8>) -> AnyKey<Vec<u8>> {
    AnyKey {
        subspace: Subspace::TelemetryMetric,
        key,
    }
}

/// The key as stored: some backends hand iterate callbacks the subspace byte too.
fn strip_subspace<'a>(key: &'a [u8], prefix: &[u8]) -> &'a [u8] {
    if key.starts_with(prefix) {
        key
    } else if key.len() > 1 && key[1..].starts_with(prefix) {
        &key[1..]
    } else {
        key
    }
}

async fn persist(server: &Server, state: &OpsState, sample: &Sample) -> trc::Result<()> {
    let mut batch = BatchBuilder::new();
    batch
        .set(
            ValueClass::Any(AnyClass {
                subspace: Subspace::TelemetryMetric,
                key: sample_key(sample.ts, sample.node),
            }),
            sample.encode(),
        )
        .set(
            ValueClass::Any(AnyClass {
                subspace: Subspace::TelemetryMetric,
                key: node_key(state.node_id),
            }),
            encode_node(sample.ts, &state.hostname),
        );
    server.store().write_batch(&mut batch).await.map(|_| ())
}

async fn purge(server: &Server, now: u64) -> trc::Result<()> {
    let cutoff = now.saturating_sub(RETENTION_SECS);
    server
        .store()
        .delete_range(any_key(sample_key(0, 0)), any_key(sample_key(cutoff, 0)))
        .await?;

    let mut stale = Vec::new();
    for (node, last_seen, _) in stored_nodes(server).await? {
        if last_seen < cutoff {
            stale.push(node);
        }
    }
    if !stale.is_empty() {
        let mut batch = BatchBuilder::new();
        for node in stale {
            batch.clear(ValueClass::Any(AnyClass {
                subspace: Subspace::TelemetryMetric,
                key: node_key(node),
            }));
        }
        server.store().write_batch(&mut batch).await?;
    }
    Ok(())
}

/// Stored samples with `from <= ts <= to`, of one node or all.
async fn stored_samples(
    server: &Server,
    from: u64,
    to: u64,
    node: Option<u64>,
) -> trc::Result<Vec<Sample>> {
    let mut samples = Vec::new();
    server
        .store()
        .iterate(
            IterateParams::new(
                any_key(sample_key(from, 0)),
                any_key(sample_key(to, u64::MAX)),
            )
            .ascending(),
            |key, value| {
                if let Some((ts, n)) = parse_sample_key(strip_subspace(key, &KEY_PREFIX_SAMPLE))
                    && node.is_none_or(|node| node == n)
                    && let Some(sample) = Sample::decode(ts, n, value)
                {
                    samples.push(sample);
                }
                Ok(samples.len() < SLOW_CAPACITY * 64)
            },
        )
        .await?;
    Ok(samples)
}

/// `(node, last_seen, hostname)` of every node record.
async fn stored_nodes(server: &Server) -> trc::Result<Vec<(u64, u64, String)>> {
    let mut nodes = Vec::new();
    server
        .store()
        .iterate(
            IterateParams::new(any_key(node_key(0)), any_key(node_key(u64::MAX))).ascending(),
            |key, value| {
                if let Some(node) = parse_node_key(strip_subspace(key, &KEY_PREFIX_NODE))
                    && let Some((last_seen, hostname)) = decode_node(value)
                {
                    nodes.push((node, last_seen, hostname));
                }
                Ok(nodes.len() < 4096)
            },
        )
        .await?;
    Ok(nodes)
}

async fn load_history(server: &Server, state: &OpsState) -> trc::Result<()> {
    let now = now();
    let samples = stored_samples(
        server,
        now.saturating_sub(RETENTION_SECS),
        now,
        Some(state.node_id),
    )
    .await?;
    let mut slow = state.slow.lock();
    for sample in samples {
        slow.push(sample);
    }
    Ok(())
}

/// Sum of every account's used quota (bytes of mail and files stored).
async fn total_quota_used(server: &Server) -> trc::Result<u64> {
    let prefix = CounterKind::Quota.byte();
    let mut accounts = Vec::new();
    server
        .store()
        .iterate(
            IterateParams::new(
                AnyKey {
                    subspace: Subspace::Counter,
                    key: vec![prefix, 0, 0, 0, 0],
                },
                AnyKey {
                    subspace: Subspace::Counter,
                    key: vec![prefix, u8::MAX, u8::MAX, u8::MAX, u8::MAX],
                },
            )
            .no_values(),
            |key, _| {
                if key.len() >= 4 {
                    let id = &key[key.len() - 4..];
                    accounts.push(u32::from_be_bytes([id[0], id[1], id[2], id[3]]));
                }
                Ok(accounts.len() < MAX_QUOTA_ACCOUNTS)
            },
        )
        .await?;
    let mut total = 0u64;
    for account_id in accounts {
        total += server.get_used_quota_account(account_id).await?.max(0) as u64;
    }
    Ok(total)
}

// ------------------------------------------------------------------ queries

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum NodeSel {
    This,
    All,
    Id(u64),
}

impl NodeSel {
    pub fn parse(s: Option<&str>) -> Option<NodeSel> {
        match s.unwrap_or("self") {
            "self" | "" => Some(NodeSel::This),
            "all" => Some(NodeSel::All),
            id => id.parse().ok().map(NodeSel::Id),
        }
    }
}

fn number(v: f64) -> Json {
    if v.fract() == 0.0 && v.abs() < 9.0e15 {
        json!(v as i64)
    } else {
        json!((v * 1000.0).round() / 1000.0)
    }
}

fn opt_number(v: Option<f64>) -> Json {
    v.map_or(Json::Null, number)
}

impl OpsState {
    /// This node's samples newer than `from`: stored-resolution history plus
    /// the 10-second samples since the last merged one.
    fn own_samples(&self, from: u64) -> Vec<Sample> {
        let slow = self.slow.lock();
        let mut samples: Vec<Sample> = slow.iter().filter(|s| s.ts > from).cloned().collect();
        let last = slow.last().map_or(0, |s| s.ts);
        drop(slow);
        samples.extend(self.fast.lock().iter().filter(|s| s.ts > last && s.ts > from).cloned());
        samples
    }

    pub fn latest(&self) -> Json {
        let fast = self.fast.lock();
        let mut values = Map::new();
        if let Some(sample) = fast.last() {
            for (i, metric) in METRICS.iter().enumerate() {
                values.insert(metric.id.to_string(), opt_number(sample.values[i]));
            }
        }
        json!({
            "node": self.node_id,
            "ts": fast.last().map(|s| s.ts),
            "values": values,
        })
    }

    pub async fn series(&self, server: &Server, range: Range, node: NodeSel) -> trc::Result<Json> {
        let now = now();
        let (from, to) = range.window(now);
        let prev_from = from.saturating_sub(range.seconds());
        let samples = match node {
            NodeSel::This => self.own_samples(prev_from),
            NodeSel::Id(id) if id == self.node_id => self.own_samples(prev_from),
            NodeSel::Id(id) => stored_samples(server, prev_from, to, Some(id)).await?,
            NodeSel::All => {
                let mut samples = stored_samples(server, prev_from, to, None).await?;
                samples.retain(|s| s.node != self.node_id);
                samples.extend(self.own_samples(prev_from));
                samples
            }
        };
        let series = series::build(&samples, range, now);

        let mut values = Map::new();
        let mut summary = Map::new();
        for (i, metric) in METRICS.iter().enumerate() {
            values.insert(
                metric.id.to_string(),
                Json::Array(series.values[i].iter().map(|v| opt_number(*v)).collect()),
            );
            summary.insert(
                metric.id.to_string(),
                json!({
                    "current": opt_number(series.summary[i].current),
                    "previous": opt_number(series.summary[i].previous),
                }),
            );
        }
        Ok(json!({
            "range": range.as_str(),
            "step": series.step,
            "from": series.from,
            "to": series.to,
            "node": match node {
                NodeSel::This => json!("self"),
                NodeSel::All => json!("all"),
                NodeSel::Id(id) => json!(id),
            },
            "nodes": series.nodes,
            "timestamps": series.timestamps,
            "series": values,
            "summary": summary,
        }))
    }

    pub async fn info(&self, server: &Server) -> Json {
        let now = now();
        let mut nodes: Vec<Json> = Vec::new();
        let mut has_self = false;
        match stored_nodes(server).await {
            Ok(stored) => {
                for (id, last_seen, hostname) in stored {
                    if now.saturating_sub(last_seen) <= NODE_ACTIVE_SECS || id == self.node_id {
                        has_self |= id == self.node_id;
                        nodes.push(json!({
                            "id": id,
                            "hostname": hostname,
                            "lastSeen": last_seen,
                            "self": id == self.node_id,
                        }));
                    }
                }
            }
            Err(err) => {
                trc::error!(err.details("XploreSuite dashboard: could not list nodes"));
            }
        }
        if !has_self {
            nodes.insert(
                0,
                json!({
                    "id": self.node_id,
                    "hostname": self.hostname,
                    "lastSeen": self.fast.lock().last().map(|s| s.ts),
                    "self": true,
                }),
            );
        }
        let vapid = server.core.jmap.vapid.as_ref();
        json!({
            "node": {
                "id": self.node_id,
                "hostname": self.hostname,
                "version": env!("CARGO_PKG_VERSION"),
                "startedAt": self.started_at,
                "uptime": now.saturating_sub(self.started_at),
            },
            "nodes": nodes,
            "sampleInterval": SAMPLE_SECS,
            "persistInterval": PERSIST_SECS,
            "retentionDays": RETENTION_DAYS,
            "ranges": ["1h", "24h", "7d"],
            "webPush": {
                "enabled": vapid.is_some(),
                "vapidPublicKey": vapid.map(|v| v.public_key()),
            },
            "tracing": {
                "maxSessions": MAX_LIVE_SESSIONS,
                "maxSessionSeconds": MAX_SESSION_SECS,
                "bufferSize": EVENT_BUFFER,
            },
            "metrics": METRICS.iter().map(|m| json!({
                "id": m.id,
                "kind": m.kind.as_str(),
                "unit": m.unit,
                "group": m.group,
                "label": m.label,
                "aggregate": m.aggregate.as_str(),
            })).collect::<Vec<_>>(),
        })
    }

    /// The newest `limit` buffered events matching `filter`, oldest first, as JSON text.
    pub fn recent(&self, filter: &Filter, limit: usize) -> Vec<Arc<FlatEvent>> {
        let events = self.events.lock();
        let mut matching: Vec<Arc<FlatEvent>> = events
            .iter()
            .rev()
            .filter(|e| filter.matches(e))
            .take(limit)
            .cloned()
            .collect();
        matching.reverse();
        matching
    }

    pub fn events_overwritten(&self) -> u64 {
        self.events.lock().overwritten()
    }

    /// A live-tracing session, or `None` when [`MAX_LIVE_SESSIONS`] are open.
    pub fn start_live(self: &Arc<Self>) -> Option<LiveSession> {
        let mut current = self.live_sessions.load(Ordering::Relaxed);
        loop {
            if current >= MAX_LIVE_SESSIONS {
                return None;
            }
            match self.live_sessions.compare_exchange(
                current,
                current + 1,
                Ordering::AcqRel,
                Ordering::Relaxed,
            ) {
                Ok(_) => {
                    return Some(LiveSession {
                        rx: self.live.subscribe(),
                        state: self.clone(),
                    });
                }
                Err(actual) => current = actual,
            }
        }
    }
}

/// An open live-tracing stream; releases its slot when dropped (client gone).
pub struct LiveSession {
    pub rx: broadcast::Receiver<Arc<FlatEvent>>,
    state: Arc<OpsState>,
}

impl Drop for LiveSession {
    fn drop(&mut self) {
        self.state.live_sessions.fetch_sub(1, Ordering::AcqRel);
    }
}
