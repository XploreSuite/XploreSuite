/*
 * SPDX-FileCopyrightText: 2026 XploreSuite contributors
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

//! XploreSuite test hook: lets end-to-end tests point a JMAP PushSubscription
//! at a mock Web Push service on the loopback interface.
//!
//! Off unless the server process is started with
//! `XPLORESUITE_TEST_PUSH_LOOPBACK=1`, which only `tests/e2e` does. Without it,
//! push URLs must be public `https://` URLs (upstream behaviour). Never set it
//! in production.

pub const TEST_PUSH_LOOPBACK_ENV: &str = "XPLORESUITE_TEST_PUSH_LOOPBACK";

pub fn test_loopback_enabled() -> bool {
    std::env::var(TEST_PUSH_LOOPBACK_ENV).is_ok_and(|value| value == "1")
}

/// A push URL on 127.0.0.1 / [::1] while the test hook is on.
pub fn is_test_loopback_url(url: &str) -> bool {
    test_loopback_enabled()
        && ["http://127.0.0.1:", "https://127.0.0.1:", "http://[::1]:", "https://[::1]:"]
            .iter()
            .any(|prefix| url.starts_with(prefix))
}
