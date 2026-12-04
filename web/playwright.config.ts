// SPDX-License-Identifier: AGPL-3.0-only
//
// XploreSuite: the one Playwright config for the web app's browser tests.
//
//   npm run test:e2e                              # from web/ (= playwright test -c playwright.config.ts)
//   npm run test:e2e -- --reporter=list
//   npm run test:e2e -- --update-snapshots        # first run: write the theme snapshots, then review them
//   npm run test:e2e -- --project=xs e2e/admin.spec.ts
//
// What it tests: the bundle we ship, a Stalwart Application (Lite export,
// Stalwart target), served the way Stalwart serves it, mounted at /webmail
// (home), /admin and /account, on 127.0.0.1 only. It does not build: build first.
//
//   tools/build-web.sh                            -> build/web/xploresuite-web.zip   (the product bundle)
//   or, in web/: npm run build:lite -- --target=stalwart
//                                                 -> web/bulwark-lite-stalwart.zip (and the unpacked web/out/)
//
// The bundle is the first that exists of: $XS_E2E_BUNDLE, ../build/web/xploresuite-web.zip,
// ./bulwark-lite-stalwart.zip, ./out (only an unpacked Stalwart-target export). With none, the run
// stops at once and names the build command. Demo mode is not needed: the tests sign in through
// the shipped OAuth sign-in against the emulated server.
//
// Projects:
//   xs                      e2e/*.spec.ts: the console inside the web app (admin.spec.ts) and the
//                           five themes x light/dark (themes.spec.ts). Server: e2e/support/xs-stalwart.mjs
//                           on 127.0.0.1:$XS_E2E_PORT (14190): upstream's Stalwart emulator
//                           (scripts/lite/lib.mjs emulateStalwartRequest) plus a stand-in for Stalwart's
//                           own routes (OAuth + PKCE, JMAP, the console's /api/schema and /api/account).
//   lite-stalwart-contract  Bulwark's own scripts/lite/smoke/lite-stalwart.spec.ts, unchanged, limited to
//                           its serving-contract test (base href and OAuth client id rewritten, cache
//                           headers, MIME map; mounted at /webmail and /bulwark), on 127.0.0.1:4183. Its
//                           other tests press the demo login's button, which the XploreSuite sign-in
//                           replaces; admin.spec.ts covers booting, sign-in and reloads instead.
//
// Not here, with their own configs and builds: scripts/lite/smoke/playwright.config.ts (the static
// target's demo export), scripts/{perf,a11y,boot-skeleton}-guard (a `next build` with DEV_MOCK_JMAP
// served by `next start`, which is not what XploreSuite ships), playwright.integration.config.ts
// (Docker stack).
//
// One worker: the emulated server keeps one scenario and one token store for the run.
import { defineConfig, devices } from "@playwright/test";
import { existsSync, readFileSync, statSync } from "node:fs";
import { resolve } from "node:path";
import { stalwartClientId, stalwartPrefixes } from "./scripts/lite/smoke/playwright.stalwart.config";
import { XS_E2E_CLIENT_ID, XS_E2E_ORIGIN, XS_E2E_PORT, XS_E2E_PREFIXES } from "./e2e/support/env";

/** STALWART_ENTRY_MARKER of scripts/lite/lib.mjs (an ES module, which this CommonJS-loaded config cannot import). */
const STALWART_ENTRY_MARKER = "data-xploresuite-lite-entry";

const contractPort = Number(process.env.LITE_STALWART_SMOKE_PORT || 4183);
if (contractPort === 8080) throw new Error("LITE_STALWART_SMOKE_PORT must not be 8080 (reserved for the dev server)");

function isBundle(path: string): boolean {
  if (!existsSync(path)) return false;
  if (statSync(path).isFile()) return path.endsWith(".zip");
  const entry = resolve(path, "index.html");
  return existsSync(entry) && readFileSync(entry, "utf8").includes(STALWART_ENTRY_MARKER);
}

function findBundle(): string {
  const candidates = process.env.XS_E2E_BUNDLE
    ? [resolve(process.env.XS_E2E_BUNDLE)]
    : [
        resolve(__dirname, "../build/web/xploresuite-web.zip"),
        resolve(__dirname, "bulwark-lite-stalwart.zip"),
        resolve(__dirname, "out"),
      ];
  const found = candidates.find(isBundle);
  if (found) return found;
  throw new Error(
    `No web bundle to test. Looked for: ${candidates.join(", ")}.\n` +
      "Build it first: tools/build-web.sh (from the repository root), or in web/: npm run build:lite -- --target=stalwart",
  );
}

const bundle = findBundle();
const server = (port: number, prefixes: readonly string[], clientId: string) =>
  `"${process.execPath}" e2e/support/xs-stalwart.mjs --bundle="${bundle}" --port=${port} --prefixes=${prefixes.join(",")} --oauth-client-id=${clientId}`;

export default defineConfig({
  timeout: 90_000,
  expect: { timeout: 15_000 },
  fullyParallel: false,
  workers: 1,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [["list"], ["html", { open: "never", outputFolder: "e2e/playwright-report" }]] : "list",
  outputDir: "e2e/test-results",
  // One snapshot per name, for every platform: computed styles, not pixels (themes.spec.ts).
  snapshotPathTemplate: "{testDir}/__snapshots__/{testFilePath}/{arg}{ext}",
  use: {
    screenshot: "only-on-failure",
    trace: "retain-on-failure",
    locale: "en-US",
    timezoneId: "Asia/Kolkata",
  },
  projects: [
    {
      name: "xs",
      testDir: "./e2e",
      testMatch: /\.spec\.ts$/,
      use: {
        ...devices["Desktop Chrome"],
        baseURL: XS_E2E_ORIGIN,
        viewport: { width: 1440, height: 900 },
      },
    },
    {
      name: "lite-stalwart-contract",
      testDir: "./scripts/lite/smoke",
      testMatch: /lite-stalwart\.spec\.ts$/,
      grep: /serves the entry for every route/,
      use: {
        ...devices["Desktop Chrome"],
        baseURL: `http://127.0.0.1:${contractPort}`,
      },
    },
  ],
  webServer: [
    {
      command: server(XS_E2E_PORT, XS_E2E_PREFIXES, XS_E2E_CLIENT_ID),
      url: `${XS_E2E_ORIGIN}/webmail/`,
      cwd: __dirname,
      reuseExistingServer: false,
      timeout: 60_000,
      stdout: "pipe",
      stderr: "pipe",
    },
    {
      command: server(contractPort, stalwartPrefixes, stalwartClientId),
      url: `http://127.0.0.1:${contractPort}/webmail/`,
      cwd: __dirname,
      reuseExistingServer: false,
      timeout: 60_000,
      stdout: "pipe",
      stderr: "pipe",
    },
  ],
});
