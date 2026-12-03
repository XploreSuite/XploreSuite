/*
 * SPDX-FileCopyrightText: 2026 XploreSuite contributors
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

//! The dashboard's metric catalogue.
//!
//! The ORDER of [`METRICS`] is part of the stored sample format (a sample stores
//! values by index): only ever append new metrics at the end, never reorder or
//! remove one (retire it by leaving it in place).

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Kind {
    /// Number of events in an interval; samples hold the delta.
    Counter,
    /// A level read at sampling time.
    Gauge,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Aggregate {
    /// Add the nodes' values (connections, memory, events).
    Sum,
    /// Every node reports the same cluster-wide value (shared queue, shared store).
    Max,
    /// Average over nodes (CPU, load).
    Avg,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct MetricDef {
    pub id: &'static str,
    pub kind: Kind,
    pub unit: &'static str,
    pub group: &'static str,
    pub label: &'static str,
    pub aggregate: Aggregate,
}

const fn counter(id: &'static str, group: &'static str, label: &'static str) -> MetricDef {
    MetricDef {
        id,
        kind: Kind::Counter,
        unit: "count",
        group,
        label,
        aggregate: Aggregate::Sum,
    }
}

const fn gauge(
    id: &'static str,
    unit: &'static str,
    group: &'static str,
    label: &'static str,
    aggregate: Aggregate,
) -> MetricDef {
    MetricDef {
        id,
        kind: Kind::Gauge,
        unit,
        group,
        label,
        aggregate,
    }
}

pub const METRICS: &[MetricDef] = &[
    counter("mail.received", "mail", "Messages received"),
    counter("mail.submitted", "mail", "Messages sent by users"),
    counter("mail.delivered.local", "mail", "Delivered to local mailboxes"),
    counter("mail.delivered.remote", "mail", "Delivered to remote servers"),
    counter("mail.deferred", "mail", "Delivery deferred (will retry)"),
    counter("mail.bounced", "mail", "Delivery failed permanently"),
    counter("mail.rejected", "mail", "Rejected during SMTP"),
    counter("spam.rejected", "security", "Spam rejected"),
    counter("spam.junk", "security", "Spam delivered to Junk"),
    counter("auth.success", "security", "Successful sign-ins"),
    counter("auth.failed", "security", "Failed sign-ins"),
    counter("security.banned", "security", "IP addresses banned"),
    counter("security.blocked", "security", "Connections from blocked IPs"),
    gauge("queue.size", "count", "queue", "Messages in queue", Aggregate::Max),
    gauge("conn.smtp", "count", "connections", "SMTP connections", Aggregate::Sum),
    gauge("conn.imap", "count", "connections", "IMAP connections", Aggregate::Sum),
    gauge("conn.pop3", "count", "connections", "POP3 connections", Aggregate::Sum),
    gauge("conn.http", "count", "connections", "HTTP connections", Aggregate::Sum),
    gauge("conn.sieve", "count", "connections", "ManageSieve connections", Aggregate::Sum),
    gauge("conn.smtp_out", "count", "connections", "Outbound SMTP connections", Aggregate::Sum),
    gauge("sys.cpu", "percent", "health", "Server CPU", Aggregate::Avg),
    gauge("sys.load1", "ratio", "health", "Load average (1 min)", Aggregate::Avg),
    gauge("sys.mem.rss", "bytes", "health", "Server memory", Aggregate::Sum),
    gauge("sys.mem.total", "bytes", "health", "Host memory", Aggregate::Sum),
    gauge("sys.disk.total", "bytes", "health", "Data disk size", Aggregate::Sum),
    gauge("sys.disk.free", "bytes", "health", "Data disk free", Aggregate::Sum),
    gauge("storage.used", "bytes", "health", "Mailbox storage used", Aggregate::Max),
];

/// Number of metrics in the catalogue (length of a sample's value array).
pub const METRIC_COUNT: usize = METRICS.len();

/// Index of a metric id in [`METRICS`].
pub fn metric_index(id: &str) -> Option<usize> {
    METRICS.iter().position(|m| m.id == id)
}

impl Kind {
    pub fn as_str(self) -> &'static str {
        match self {
            Kind::Counter => "counter",
            Kind::Gauge => "gauge",
        }
    }
}

impl Aggregate {
    pub fn as_str(self) -> &'static str {
        match self {
            Aggregate::Sum => "sum",
            Aggregate::Max => "max",
            Aggregate::Avg => "avg",
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn ids_unique_and_indexed() {
        for (i, m) in METRICS.iter().enumerate() {
            assert_eq!(metric_index(m.id), Some(i), "duplicate id {}", m.id);
        }
        assert_eq!(metric_index("nope"), None);
    }

    #[test]
    fn counters_sum_and_units_known() {
        for m in METRICS {
            if m.kind == Kind::Counter {
                assert_eq!(m.aggregate, Aggregate::Sum, "{}", m.id);
                assert_eq!(m.unit, "count", "{}", m.id);
            }
            assert!(["count", "bytes", "percent", "ratio"].contains(&m.unit));
        }
    }

    /// The stored format depends on these positions: changing them corrupts history.
    #[test]
    fn stored_positions_are_stable() {
        assert_eq!(METRICS[0].id, "mail.received");
        assert_eq!(METRICS[10].id, "auth.failed");
        assert_eq!(METRICS[13].id, "queue.size");
        assert_eq!(METRICS[26].id, "storage.used");
        assert_eq!(METRIC_COUNT, 27);
    }
}
