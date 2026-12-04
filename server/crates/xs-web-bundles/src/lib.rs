/*
 * SPDX-FileCopyrightText: 2026 XploreSuite contributors
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

//! The XploreSuite web bundles, compiled into the binary. `build.rs` copies them into `OUT_DIR`
//! from `build/web/` at the repository root (override with `XPLORESUITE_WEB_DIR`); a bundle that
//! was not built is embedded as an empty slice. The binary hands them to
//! `common::manager::xploresuite_web::install_bundles` before the server starts.

/// The web app (mail, calendar, contacts, files, settings, admin and account console).
pub static WEB_ZIP: &[u8] = include_bytes!(concat!(env!("OUT_DIR"), "/xploresuite-web.zip"));

/// The office editor (WebAssembly engine and its host page).
pub static OFFICE_ZIP: &[u8] = include_bytes!(concat!(env!("OUT_DIR"), "/xploresuite-office.zip"));
