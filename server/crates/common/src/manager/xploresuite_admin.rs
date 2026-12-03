/*
 * SPDX-FileCopyrightText: 2026 XploreSuite contributors
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

//! XploreSuite patch: the admin / account web UI is our own AGPL build of Stalwart WebUI
//! (enterprise code removed, XploreSuite brand), embedded in the binary. The server never
//! downloads a UI bundle from GitHub (upstream's prebuilt bundle contains SEL-licensed enterprise code).
//!
//! The zip is produced by `tools/build-admin-ui.sh` at
//! `build/apps/xploresuite-admin.zip` (repo root) and must exist before `cargo build`.

/// `resource_url` of the default admin Application.
pub const EMBEDDED_ADMIN_URL: &str = "embedded://xploresuite-admin";

/// Description of the default admin Application.
pub const EMBEDDED_ADMIN_DESCRIPTION: &str = "XploreSuite Admin";

/// The admin UI bundle (same format as upstream's webui.zip, manifest id `webui`).
pub static EMBEDDED_ADMIN_ZIP: &[u8] = include_bytes!(concat!(
    env!("CARGO_MANIFEST_DIR"),
    "/../../../../build/apps/xploresuite-admin.zip"
));

/// Data stores created by an upstream build point the admin Application at upstream's
/// GitHub release. Serve our embedded bundle instead, so an existing install never fetches
/// (or keeps serving a cached copy of) the prebuilt upstream UI.
pub fn effective_url(url: String) -> String {
    if url.starts_with("https://github.com/stalwartlabs/webui/") {
        EMBEDDED_ADMIN_URL.to_string()
    } else {
        url
    }
}

pub fn is_embedded(url: &str) -> bool {
    url == EMBEDDED_ADMIN_URL
}
