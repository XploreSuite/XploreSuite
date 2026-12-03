/*
 * SPDX-FileCopyrightText: 2026 XploreSuite contributors
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

//! XploreSuite patch: every XploreSuite web bundle is built from this repository (`./build.sh`
//! or `tools/build-web.sh`) and embedded in the binary. The server never downloads a UI bundle
//! (upstream's prebuilt admin bundle contains SEL-licensed enterprise code) and nothing has to be
//! registered by hand: on every start each embedded bundle gets its Application object if none
//! with its `embedded://` URL exists yet (see `defaults.rs`).
//!
//! The bundles are copied into `OUT_DIR` by `build.rs` from `build/web/` at the repository root
//! (override with `XPLORESUITE_WEB_DIR`). A bundle that was not built is embedded as an empty
//! file: the server then runs without that UI (protocol-only builds, `cargo test`) and logs it.

/// One web bundle compiled into the binary.
pub struct EmbeddedApp {
    /// `resource_url` of its Application object.
    pub url: &'static str,
    /// Description of its Application object.
    pub description: &'static str,
    /// URL prefixes it is mounted at (first start).
    pub prefixes: &'static [&'static str],
    /// The zip (Stalwart application bundle format, `stalwart-app.json` at the root).
    pub zip: &'static [u8],
}

/// The web app: mail, calendar, contacts, files, settings, the admin and account console and
/// the setup wizard. One bundle (one OAuth client, one session) mounted at every entry prefix;
/// the app picks the section from the prefix it was loaded under.
pub static WEB: EmbeddedApp = EmbeddedApp {
    url: EMBEDDED_WEB_URL,
    description: "XploreSuite",
    prefixes: &["/webmail", "/admin", "/account"],
    zip: include_bytes!(concat!(env!("OUT_DIR"), "/xploresuite-web.zip")),
};

/// The office editor (WebAssembly engine and its host page).
pub static OFFICE: EmbeddedApp = EmbeddedApp {
    url: "embedded://xploresuite-office",
    description: "XploreSuite Office",
    prefixes: &["/office"],
    zip: include_bytes!(concat!(env!("OUT_DIR"), "/xploresuite-office.zip")),
};

/// Every embedded bundle.
pub static EMBEDDED_APPS: &[&EmbeddedApp] = &[&WEB, &OFFICE];

/// `resource_url` of the web app's Application.
pub const EMBEDDED_WEB_URL: &str = "embedded://xploresuite-web";

/// URL of the separate admin bundle of earlier XploreSuite builds (now part of [`WEB`]).
pub const RETIRED_ADMIN_URL: &str = "embedded://xploresuite-admin";

/// Data stores created by an upstream build point the admin Application at upstream's GitHub
/// release, and earlier XploreSuite builds at the separate admin bundle. Serve the embedded web
/// app instead, so an existing install never fetches (or keeps serving a cached copy of) the
/// prebuilt upstream UI.
pub fn effective_url(url: String) -> String {
    if url.starts_with("https://github.com/stalwartlabs/webui/") || url == RETIRED_ADMIN_URL {
        WEB.url.to_string()
    } else {
        url
    }
}

/// The embedded bundle behind `url`, if any.
pub fn embedded(url: &str) -> Option<&'static EmbeddedApp> {
    EMBEDDED_APPS.iter().copied().find(|app| app.url == url)
}

pub fn is_embedded(url: &str) -> bool {
    embedded(url).is_some()
}
