/*
 * SPDX-FileCopyrightText: 2026 XploreSuite contributors
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

//! Chart series: samples of one or more nodes bucketed over a time range.

use crate::{
    catalog::{Aggregate, Kind, METRIC_COUNT, METRICS},
    sample::Sample,
};

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Range {
    Hour,
    Day,
    Week,
}

impl Range {
    pub fn parse(s: &str) -> Option<Range> {
        match s {
            "1h" => Some(Range::Hour),
            "24h" | "1d" => Some(Range::Day),
            "7d" | "1w" => Some(Range::Week),
            _ => None,
        }
    }

    pub fn as_str(self) -> &'static str {
        match self {
            Range::Hour => "1h",
            Range::Day => "24h",
            Range::Week => "7d",
        }
    }

    /// Bucket width in seconds.
    pub fn step(self) -> u64 {
        match self {
            Range::Hour => 60,
            Range::Day => 300,
            Range::Week => 1800,
        }
    }

    pub fn points(self) -> usize {
        match self {
            Range::Hour => 60,
            Range::Day => 288,
            Range::Week => 336,
        }
    }

    pub fn seconds(self) -> u64 {
        self.step() * self.points() as u64
    }

    /// `(from, to)` of the window ending with the bucket that contains `now`.
    pub fn window(self, now: u64) -> (u64, u64) {
        let step = self.step();
        let to = (now / step + 1) * step;
        (to.saturating_sub(self.seconds()), to)
    }
}

#[derive(Debug, Clone, PartialEq)]
pub struct Summary {
    /// Counters: total in the window. Gauges: newest value in the window.
    pub current: Option<f64>,
    /// Counters: total in the window before. Gauges: oldest value in the window.
    pub previous: Option<f64>,
}

#[derive(Debug, Clone, PartialEq)]
pub struct Series {
    pub range: Range,
    pub step: u64,
    pub from: u64,
    pub to: u64,
    /// Start of each bucket.
    pub timestamps: Vec<u64>,
    /// `values[metric][bucket]`.
    pub values: Vec<Vec<Option<f64>>>,
    pub summary: Vec<Summary>,
    /// Nodes that contributed at least one sample to the window, sorted.
    pub nodes: Vec<u64>,
}

/// Per node per bucket accumulator.
#[derive(Clone, Copy, Default)]
struct Acc {
    sum: f64,
    n: u32,
}

impl Acc {
    fn add(&mut self, v: f64) {
        self.sum += v;
        self.n += 1;
    }

    /// Counter: the events in the bucket; gauge: the average level.
    fn value(&self, kind: Kind) -> Option<f64> {
        match (self.n, kind) {
            (0, _) => None,
            (_, Kind::Counter) => Some(self.sum),
            (n, Kind::Gauge) => Some(self.sum / n as f64),
        }
    }
}

fn combine(aggregate: Aggregate, values: impl Iterator<Item = f64>) -> Option<f64> {
    let mut n = 0u32;
    let mut acc = 0.0f64;
    for v in values {
        acc = match (n, aggregate) {
            (0, _) => v,
            (_, Aggregate::Sum | Aggregate::Avg) => acc + v,
            (_, Aggregate::Max) => acc.max(v),
        };
        n += 1;
    }
    match (n, aggregate) {
        (0, _) => None,
        (n, Aggregate::Avg) => Some(acc / n as f64),
        _ => Some(acc),
    }
}

/// Bucket index of a sample: a sample stamped at the END of its interval
/// belongs to the bucket in which the interval ends (exclusive end).
fn bucket_of(ts: u64, from: u64, to: u64, step: u64) -> Option<usize> {
    let t = ts.checked_sub(1)?;
    (t >= from && t < to).then(|| ((t - from) / step) as usize)
}

/// Builds the series for `range` ending at the bucket containing `now`, from
/// samples of any number of nodes (in any order). Samples of the window before
/// are used for the counters' `summary.previous`.
pub fn build(samples: &[Sample], range: Range, now: u64) -> Series {
    let (from, to) = range.window(now);
    let step = range.step();
    let points = range.points();
    let prev_from = from.saturating_sub(range.seconds());

    let mut nodes: Vec<u64> = Vec::new();
    for s in samples {
        if bucket_of(s.ts, from, to, step).is_some() && !nodes.contains(&s.node) {
            nodes.push(s.node);
        }
    }
    nodes.sort_unstable();

    // acc[node][metric][bucket]
    let mut acc = vec![vec![vec![Acc::default(); points]; METRIC_COUNT]; nodes.len()];
    let mut previous_totals = [Acc::default(); METRIC_COUNT];
    for s in samples {
        if let Some(b) = bucket_of(s.ts, from, to, step) {
            let n = nodes.binary_search(&s.node).unwrap_or(0);
            for (m, v) in s.values.iter().enumerate() {
                if let Some(v) = v {
                    acc[n][m][b].add(*v);
                }
            }
        } else if bucket_of(s.ts, prev_from, from, step).is_some() {
            for (m, v) in s.values.iter().enumerate() {
                if let Some(v) = v
                    && METRICS[m].kind == Kind::Counter
                {
                    previous_totals[m].add(*v);
                }
            }
        }
    }

    let mut values = Vec::with_capacity(METRIC_COUNT);
    let mut summary = Vec::with_capacity(METRIC_COUNT);
    for (m, def) in METRICS.iter().enumerate() {
        let row: Vec<Option<f64>> = (0..points)
            .map(|b| {
                combine(
                    def.aggregate,
                    acc.iter().filter_map(|per_node| per_node[m][b].value(def.kind)),
                )
            })
            .collect();
        summary.push(match def.kind {
            Kind::Counter => Summary {
                current: row
                    .iter()
                    .flatten()
                    .copied()
                    .reduce(|a, b| a + b),
                previous: previous_totals[m].value(Kind::Counter),
            },
            Kind::Gauge => Summary {
                current: row.iter().rev().flatten().next().copied(),
                previous: row.iter().flatten().next().copied(),
            },
        });
        values.push(row);
    }

    Series {
        range,
        step,
        from,
        to,
        timestamps: (0..points as u64).map(|i| from + i * step).collect(),
        values,
        summary,
        nodes,
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::catalog::metric_index;

    fn idx(id: &str) -> usize {
        metric_index(id).unwrap()
    }

    fn sample(ts: u64, node: u64, vals: &[(&str, f64)]) -> Sample {
        let mut s = Sample::empty(ts, node, 60);
        for (id, v) in vals {
            s.values[idx(id)] = Some(*v);
        }
        s
    }

    const NOW: u64 = 1_764_753_630; // 30 s into a minute

    #[test]
    fn window_and_timestamps() {
        let (from, to) = Range::Hour.window(NOW);
        assert_eq!(to, 1_764_753_660);
        assert_eq!(to - from, 3600);
        let s = build(&[], Range::Hour, NOW);
        assert_eq!(s.timestamps.len(), 60);
        assert_eq!(s.timestamps[0], from);
        assert_eq!(*s.timestamps.last().unwrap(), to - 60);
        assert!(s.values.iter().all(|row| row.iter().all(Option::is_none)));
        assert!(s.summary.iter().all(|x| x.current.is_none() && x.previous.is_none()));
        assert!(s.nodes.is_empty());
        assert_eq!(Range::Day.points() as u64 * Range::Day.step(), 86_400);
        assert_eq!(Range::Week.points() as u64 * Range::Week.step(), 7 * 86_400);
        assert_eq!(Range::parse("24h"), Some(Range::Day));
        assert_eq!(Range::parse("2h"), None);
    }

    #[test]
    fn counters_add_up_gauges_average_per_bucket() {
        let (from, _) = Range::Day.window(NOW); // 5-minute buckets
        let samples: Vec<Sample> = (1..=5)
            .map(|i| {
                sample(
                    from + i * 60,
                    1,
                    &[("mail.received", 2.0), ("conn.imap", i as f64)],
                )
            })
            .collect();
        let s = build(&samples, Range::Day, NOW);
        assert_eq!(s.values[idx("mail.received")][0], Some(10.0));
        assert_eq!(s.values[idx("conn.imap")][0], Some(3.0)); // avg of 1..=5
        assert_eq!(s.values[idx("mail.received")][1], None);
        assert_eq!(s.summary[idx("mail.received")].current, Some(10.0));
        assert_eq!(s.summary[idx("conn.imap")].current, Some(3.0));
        assert_eq!(s.nodes, vec![1]);
    }

    #[test]
    fn boundary_sample_goes_to_bucket_it_ends_in() {
        let (from, to) = Range::Hour.window(NOW);
        // covers [from, from+60): stamped from+60 -> bucket 0
        let s = build(&[sample(from + 60, 1, &[("auth.failed", 1.0)])], Range::Hour, NOW);
        assert_eq!(s.values[idx("auth.failed")][0], Some(1.0));
        // stamped exactly `from` -> previous window, not in this one
        let s = build(&[sample(from, 1, &[("auth.failed", 1.0)])], Range::Hour, NOW);
        assert!(s.values[idx("auth.failed")].iter().all(Option::is_none));
        assert_eq!(s.summary[idx("auth.failed")].previous, Some(1.0));
        // after the window: ignored
        let s = build(&[sample(to + 61, 1, &[("auth.failed", 1.0)])], Range::Hour, NOW);
        assert_eq!(s.summary[idx("auth.failed")].current, None);
    }

    #[test]
    fn nodes_combine_by_aggregate() {
        let (from, _) = Range::Hour.window(NOW);
        let t = from + 120;
        let samples = [
            sample(t, 1, &[("conn.http", 3.0), ("queue.size", 7.0), ("sys.cpu", 10.0), ("mail.received", 1.0)]),
            sample(t, 2, &[("conn.http", 5.0), ("queue.size", 7.0), ("sys.cpu", 30.0), ("mail.received", 4.0)]),
        ];
        let s = build(&samples, Range::Hour, NOW);
        assert_eq!(s.values[idx("conn.http")][1], Some(8.0)); // sum
        assert_eq!(s.values[idx("queue.size")][1], Some(7.0)); // max (shared queue)
        assert_eq!(s.values[idx("sys.cpu")][1], Some(20.0)); // avg
        assert_eq!(s.values[idx("mail.received")][1], Some(5.0));
        assert_eq!(s.nodes, vec![1, 2]);
    }

    #[test]
    fn summary_previous_window_and_gauge_change() {
        let (from, to) = Range::Hour.window(NOW);
        let samples = [
            sample(from - 600, 1, &[("mail.received", 3.0), ("queue.size", 100.0)]),
            sample(from + 60, 1, &[("mail.received", 1.0), ("queue.size", 2.0)]),
            sample(to - 60, 1, &[("mail.received", 1.0), ("queue.size", 5.0)]),
        ];
        let s = build(&samples, Range::Hour, NOW);
        let r = &s.summary[idx("mail.received")];
        assert_eq!((r.current, r.previous), (Some(2.0), Some(3.0)));
        let q = &s.summary[idx("queue.size")];
        assert_eq!((q.current, q.previous), (Some(5.0), Some(2.0)));
        // samples older than the previous window are ignored
        let old = [sample(from - 7200, 1, &[("mail.received", 9.0)])];
        assert_eq!(build(&old, Range::Hour, NOW).summary[idx("mail.received")].previous, None);
    }

    #[test]
    fn ten_second_samples_bucket_into_minutes() {
        let (from, _) = Range::Hour.window(NOW);
        let mut samples = Vec::new();
        for i in 1..=12u64 {
            let mut s = Sample::empty(from + i * 10, 1, 10);
            s.values[idx("auth.success")] = Some(1.0);
            samples.push(s);
        }
        let s = build(&samples, Range::Hour, NOW);
        assert_eq!(s.values[idx("auth.success")][0], Some(6.0));
        assert_eq!(s.values[idx("auth.success")][1], Some(6.0));
    }
}
