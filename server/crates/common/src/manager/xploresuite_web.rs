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
//! The bundles live in the leaf crate `xs-web-bundles` (copied from `build/web/` at the repository
//! root by its `build.rs`), which only the binary depends on, so a rebuilt bundle does not
//! recompile this crate and everything built on it. The binary hands them over with
//! [`install_bundles`] before the server starts. A bundle that was not built (or not installed:
//! `cargo test`) is empty: the server then runs without that UI and logs it.

use std::sync::OnceLock;

static BUNDLES: OnceLock<[&'static [u8]; 2]> = OnceLock::new();

/// Hands the embedded bundles to the server (the binary calls this once, before it starts).
/// Returns false if bundles were installed already (the first ones stay).
pub fn install_bundles(web: &'static [u8], office: &'static [u8]) -> bool {
    BUNDLES.set([web, office]).is_ok()
}

/// One web bundle compiled into the binary.
pub struct EmbeddedApp {
    /// `resource_url` of its Application object.
    pub url: &'static str,
    /// Description of its Application object.
    pub description: &'static str,
    /// URL prefixes it is mounted at (first start).
    pub prefixes: &'static [&'static str],
    /// Index of its zip in the installed bundles.
    slot: usize,
}

impl EmbeddedApp {
    /// The zip (application bundle format, `xploresuite-app.json` at the root); empty when the
    /// binary was built without it or no bundles were installed.
    pub fn zip(&self) -> &'static [u8] {
        BUNDLES.get().map_or(&[], |bundles| bundles[self.slot])
    }
}

/// The web app: mail, calendar, contacts, files, settings, the admin and account console and
/// the setup wizard. One bundle (one OAuth client, one session) mounted at every entry prefix;
/// the app picks the section from the prefix it was loaded under.
pub static WEB: EmbeddedApp = EmbeddedApp {
    url: EMBEDDED_WEB_URL,
    description: "XploreSuite",
    prefixes: &["/webmail", "/admin", "/account"],
    slot: 0,
};

/// The office editor (WebAssembly engine and its host page).
pub static OFFICE: EmbeddedApp = EmbeddedApp {
    url: "embedded://xploresuite-office",
    description: "XploreSuite Office",
    prefixes: &["/office"],
    slot: 1,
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

/// Where an embedded bundle is served, as a mount path (`"/office/"`): its zip is in the binary
/// (`zip_present`), an enabled Application has its `embedded://` URL (`enabled`: URL and
/// normalized prefixes of every enabled Application) and one of that Application's prefixes is
/// routed (unpacked and in service). `None` when any of these is missing. The JMAP session
/// advertises the office editor (`urn:xploresuite:office`) only when this is `Some`.
pub fn served_mount<'a>(
    app: &EmbeddedApp,
    zip_present: bool,
    enabled: impl IntoIterator<Item = (&'a str, &'a [String])>,
    is_routed: impl Fn(&str) -> bool,
) -> Option<String> {
    if !zip_present {
        return None;
    }
    enabled
        .into_iter()
        .filter(|(url, _)| *url == app.url)
        .flat_map(|(_, prefixes)| prefixes.iter())
        .find(|prefix| !prefix.is_empty() && is_routed(prefix))
        .map(|prefix| format!("/{prefix}/"))
}

#[cfg(test)]
mod tests {
    use super::{OFFICE, WEB, install_bundles, served_mount};

    #[test]
    fn served_mount_needs_the_zip_an_enabled_app_and_a_route() {
        let office = vec!["office".to_string()];
        let web = vec!["webmail".to_string(), "admin".to_string()];
        let apps = [(WEB.url, web.as_slice()), (OFFICE.url, office.as_slice())];
        let routed = |p: &str| p == "office" || p == "webmail";
        // present: zip in the binary, Application enabled, prefix routed
        assert_eq!(
            served_mount(&OFFICE, true, apps, routed).as_deref(),
            Some("/office/")
        );
        // no office zip in this binary
        assert_eq!(served_mount(&OFFICE, false, apps, routed), None);
        // the office Application is disabled (only enabled ones are listed)
        assert_eq!(
            served_mount(&OFFICE, true, [(WEB.url, web.as_slice())], routed),
            None
        );
        // enabled but not unpacked / not in service
        assert_eq!(served_mount(&OFFICE, true, apps, |p: &str| p == "webmail"), None);
        // another Application at /office does not count
        let other = [("https://example.test/app.zip", office.as_slice())];
        assert_eq!(served_mount(&OFFICE, true, other, routed), None);
        // an admin-chosen prefix is reported as it is served
        let moved = vec!["docs".to_string()];
        assert_eq!(
            served_mount(&OFFICE, true, [(OFFICE.url, moved.as_slice())], |p: &str| p == "docs")
                .as_deref(),
            Some("/docs/")
        );
    }

    #[test]
    fn bundles_are_empty_until_installed_and_installed_once() {
        static W: &[u8] = b"web";
        static O: &[u8] = b"office";
        // no other test in this crate installs bundles
        assert!(WEB.zip().is_empty() && OFFICE.zip().is_empty());
        assert!(install_bundles(W, O));
        assert_eq!((WEB.zip(), OFFICE.zip()), (W, O));
        assert!(!install_bundles(b"other", b"other"));
        assert_eq!(WEB.zip(), W);
    }
}
