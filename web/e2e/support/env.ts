// SPDX-License-Identifier: AGPL-3.0-only
//
// XploreSuite e2e: where the test server listens and who signs in. Shared by
// playwright.config.ts and the specs; the account and password mirror
// E2E_USER / E2E_PASSWORD in ./xs-stalwart.mjs.

/** 127.0.0.1 only; never 8080 (the dev server's port). Not 4190 either: that is ManageSieve's port,
 *  which a running dev instance holds (scripts/provision-dev.py moves only privileged ports). */
export const XS_E2E_PORT = Number(process.env.XS_E2E_PORT || 14190);
if (XS_E2E_PORT === 8080) throw new Error("XS_E2E_PORT must not be 8080 (reserved for the dev server)");

export const XS_E2E_ORIGIN = `http://127.0.0.1:${XS_E2E_PORT}`;

/** The OAuth client id the emulated Stalwart injects into the entry document (meta oauth-client-id). */
export const XS_E2E_CLIENT_ID = "xploresuite-web";

/** Mount prefixes of the one web bundle, home first. */
export const XS_E2E_PREFIXES = ["/webmail", "/admin", "/account"] as const;

export const XS_E2E_USER = "admin@example.test";
export const XS_E2E_PASSWORD = "xs-e2e-password";
