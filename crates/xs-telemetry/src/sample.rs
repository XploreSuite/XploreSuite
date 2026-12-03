/*
 * SPDX-FileCopyrightText: 2026 XploreSuite contributors
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

//! One sample of every catalogue metric on one node, and its stored form.

use crate::catalog::{Kind, METRIC_COUNT, METRICS};

/// Format version byte of [`Sample::encode`].
const FORMAT_V1: u8 = 1;

#[derive(Debug, Clone, PartialEq)]
pub struct Sample {
    /// Unix seconds at the END of the interval the sample covers.
    pub ts: u64,
    pub node: u64,
    /// Seconds the sample covers (10 for live samples, 60 for stored ones).
    pub interval: u32,
    /// By catalogue index; `None` = not measured. Counters hold the number of
    /// events during the interval, gauges the value (average for merged samples).
    pub values: [Option<f64>; METRIC_COUNT],
}

impl Sample {
    pub fn empty(ts: u64, node: u64, interval: u32) -> Self {
        Sample {
            ts,
            node,
            interval,
            values: [None; METRIC_COUNT],
        }
    }

    /// Stored value: `[version][interval u32][count u16]` then `count` times
    /// `[index u16][f64 bits]`, all big-endian; unmeasured metrics are left out.
    /// (Time and node are in the store key.)
    pub fn encode(&self) -> Vec<u8> {
        let present = self.values.iter().filter(|v| v.is_some()).count();
        let mut out = Vec::with_capacity(7 + present * 10);
        out.push(FORMAT_V1);
        out.extend_from_slice(&self.interval.to_be_bytes());
        out.extend_from_slice(&(present as u16).to_be_bytes());
        for (i, v) in self.values.iter().enumerate() {
            if let Some(v) = v {
                out.extend_from_slice(&(i as u16).to_be_bytes());
                out.extend_from_slice(&v.to_bits().to_be_bytes());
            }
        }
        out
    }

    /// Inverse of [`Sample::encode`]. Unknown indexes (written by a newer
    /// version) are skipped; a truncated or unknown-version value is `None`.
    pub fn decode(ts: u64, node: u64, bytes: &[u8]) -> Option<Sample> {
        let (&version, rest) = bytes.split_first()?;
        if version != FORMAT_V1 || rest.len() < 6 {
            return None;
        }
        let interval = u32::from_be_bytes(rest[0..4].try_into().ok()?);
        let count = u16::from_be_bytes(rest[4..6].try_into().ok()?) as usize;
        let body = &rest[6..];
        if body.len() != count * 10 {
            return None;
        }
        let mut sample = Sample::empty(ts, node, interval);
        for chunk in body.chunks_exact(10) {
            let index = u16::from_be_bytes([chunk[0], chunk[1]]) as usize;
            let value = f64::from_bits(u64::from_be_bytes(chunk[2..10].try_into().ok()?));
            if index < METRIC_COUNT && value.is_finite() {
                sample.values[index] = Some(value);
            }
        }
        Some(sample)
    }

    /// Merges consecutive samples of one node into one covering all of them:
    /// counters are added, gauges averaged. `ts` is the newest sample's.
    pub fn merge<'a>(samples: impl IntoIterator<Item = &'a Sample>) -> Option<Sample> {
        let mut merged: Option<Sample> = None;
        let mut gauge_counts = [0u32; METRIC_COUNT];
        for s in samples {
            let m = merged.get_or_insert_with(|| Sample::empty(s.ts, s.node, 0));
            m.ts = m.ts.max(s.ts);
            m.interval += s.interval;
            for (i, v) in s.values.iter().enumerate() {
                let Some(v) = *v else { continue };
                let slot = &mut m.values[i];
                *slot = Some(slot.unwrap_or(0.0) + v);
                if METRICS[i].kind == Kind::Gauge {
                    gauge_counts[i] += 1;
                }
            }
        }
        let mut merged = merged?;
        for (i, n) in gauge_counts.iter().enumerate() {
            if *n > 0
                && let Some(v) = merged.values[i].as_mut()
            {
                *v /= *n as f64;
            }
        }
        Some(merged)
    }
}

/// Store key of a sample: `xs` `1` + time + node, all big-endian, so a range
/// scan over time returns every node's samples in time order.
pub const KEY_PREFIX_SAMPLE: [u8; 3] = [b'x', b's', 1];
/// Store key of a node's "last seen" record: `xs` `2` + node.
pub const KEY_PREFIX_NODE: [u8; 3] = [b'x', b's', 2];

pub fn sample_key(ts: u64, node: u64) -> Vec<u8> {
    let mut key = Vec::with_capacity(19);
    key.extend_from_slice(&KEY_PREFIX_SAMPLE);
    key.extend_from_slice(&ts.to_be_bytes());
    key.extend_from_slice(&node.to_be_bytes());
    key
}

/// `(ts, node)` of a sample key, or `None` if it is not one.
pub fn parse_sample_key(key: &[u8]) -> Option<(u64, u64)> {
    let rest = key.strip_prefix(&KEY_PREFIX_SAMPLE[..])?;
    if rest.len() != 16 {
        return None;
    }
    Some((
        u64::from_be_bytes(rest[0..8].try_into().ok()?),
        u64::from_be_bytes(rest[8..16].try_into().ok()?),
    ))
}

pub fn node_key(node: u64) -> Vec<u8> {
    let mut key = Vec::with_capacity(11);
    key.extend_from_slice(&KEY_PREFIX_NODE);
    key.extend_from_slice(&node.to_be_bytes());
    key
}

pub fn parse_node_key(key: &[u8]) -> Option<u64> {
    let rest = key.strip_prefix(&KEY_PREFIX_NODE[..])?;
    Some(u64::from_be_bytes(rest.try_into().ok()?))
}

/// Node record value: last-seen time + host name.
pub fn encode_node(last_seen: u64, hostname: &str) -> Vec<u8> {
    let mut out = Vec::with_capacity(8 + hostname.len());
    out.extend_from_slice(&last_seen.to_be_bytes());
    out.extend_from_slice(hostname.as_bytes());
    out
}

pub fn decode_node(bytes: &[u8]) -> Option<(u64, String)> {
    if bytes.len() < 8 {
        return None;
    }
    Some((
        u64::from_be_bytes(bytes[0..8].try_into().ok()?),
        String::from_utf8_lossy(&bytes[8..]).into_owned(),
    ))
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::catalog::metric_index;

    fn idx(id: &str) -> usize {
        metric_index(id).unwrap()
    }

    #[test]
    fn encode_decode_roundtrip() {
        let mut s = Sample::empty(1_764_750_000, 3, 60);
        s.values[idx("mail.received")] = Some(5.0);
        s.values[idx("sys.cpu")] = Some(12.5);
        s.values[idx("storage.used")] = Some(1.5e12);
        let bytes = s.encode();
        assert_eq!(bytes.len(), 7 + 3 * 10);
        assert_eq!(Sample::decode(s.ts, s.node, &bytes), Some(s));
    }

    #[test]
    fn decode_rejects_garbage_and_skips_unknown() {
        assert_eq!(Sample::decode(1, 1, &[]), None);
        assert_eq!(Sample::decode(1, 1, &[9, 0, 0, 0, 60, 0, 0]), None);
        assert_eq!(Sample::decode(1, 1, &[1, 0, 0, 0, 60, 0, 1]), None); // truncated
        // index 999 (from a newer catalogue) is ignored, NaN dropped
        let mut v = vec![1, 0, 0, 0, 60, 0, 2];
        v.extend_from_slice(&999u16.to_be_bytes());
        v.extend_from_slice(&1.0f64.to_bits().to_be_bytes());
        v.extend_from_slice(&0u16.to_be_bytes());
        v.extend_from_slice(&f64::NAN.to_bits().to_be_bytes());
        let s = Sample::decode(1, 1, &v).unwrap();
        assert!(s.values.iter().all(|v| v.is_none()));
        assert_eq!(s.interval, 60);
    }

    #[test]
    fn merge_sums_counters_averages_gauges() {
        let mut a = Sample::empty(10, 1, 10);
        let mut b = Sample::empty(20, 1, 10);
        a.values[idx("auth.failed")] = Some(2.0);
        b.values[idx("auth.failed")] = Some(3.0);
        a.values[idx("conn.imap")] = Some(4.0);
        b.values[idx("conn.imap")] = Some(6.0);
        b.values[idx("sys.cpu")] = Some(50.0);
        let m = Sample::merge([&a, &b]).unwrap();
        assert_eq!(m.ts, 20);
        assert_eq!(m.interval, 20);
        assert_eq!(m.values[idx("auth.failed")], Some(5.0));
        assert_eq!(m.values[idx("conn.imap")], Some(5.0));
        assert_eq!(m.values[idx("sys.cpu")], Some(50.0));
        assert_eq!(m.values[idx("mail.received")], None);
        assert_eq!(Sample::merge(std::iter::empty()), None);
    }

    #[test]
    fn keys_sort_by_time_then_node() {
        let k1 = sample_key(100, 9);
        let k2 = sample_key(101, 1);
        let k3 = sample_key(101, 2);
        assert!(k1 < k2 && k2 < k3);
        assert_eq!(parse_sample_key(&k3), Some((101, 2)));
        assert_eq!(parse_sample_key(&node_key(1)), None);
        assert_eq!(parse_node_key(&node_key(7)), Some(7));
        assert_eq!(
            decode_node(&encode_node(42, "mx1.example.org")),
            Some((42, "mx1.example.org".to_string()))
        );
        assert_eq!(decode_node(&[1, 2]), None);
    }
}
