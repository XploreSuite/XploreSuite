/*
 * SPDX-FileCopyrightText: 2026 XploreSuite contributors
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

//! Pure building blocks for XploreSuite's admin dashboard and live tracing.
//!
//! Nothing here talks to the network, the store or the clock; the server side
//! (`vendor/stalwart/crates/common/src/telemetry/xs_ops`) feeds it data. See
//! `docs/dashboard.md` for the HTTP API built on top.

pub mod catalog;
pub mod json;
pub mod redact;
pub mod ring;
pub mod sample;
pub mod series;
pub mod trace;

pub use catalog::{Aggregate, Kind, METRICS, MetricDef, metric_index};
pub use ring::Ring;
pub use sample::Sample;
