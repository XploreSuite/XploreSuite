// SPDX-License-Identifier: AGPL-3.0-only
//
// The component library's browser tests: the gallery (/<locale>/ui, web/components/ui/gallery) in all
// five themes x light/dark: a visual snapshot of every theme x mode, an axe accessibility scan of each,
// keyboard focus rings, reduced motion, and that every section renders in all ten cells.
//
//   npx playwright test -c playwright.ui-gallery.config.ts                      (build server only)
//   npx playwright test -c playwright.ui-gallery.config.ts --update-snapshots   (after a reviewed look change)
//
// Server: the web app's dev server on 127.0.0.1:$XS_UI_PORT (3077), started here unless one already
// runs there. JMAP_SERVER_URL points nowhere (127.0.0.1:9): the gallery needs no mail server, and with
// it set the first-run wizard stays off. Nothing leaves 127.0.0.1 (the gallery uses the self-hosted fonts).
import { defineConfig, devices } from "@playwright/test";

const port = Number(process.env.XS_UI_PORT || 3077);

export default defineConfig({
  testDir: "./e2e-ui",
  testMatch: /\.spec\.ts$/,
  snapshotPathTemplate: "{testDir}/__snapshots__/{testFilePath}/{arg}{ext}",
  timeout: 300_000,
  expect: { timeout: 30_000, toHaveScreenshot: { maxDiffPixelRatio: 0.002, animations: "disabled", caret: "hide" } },
  workers: 1,
  retries: 0,
  reporter: [["list"]],
  use: {
    ...devices["Desktop Chrome"],
    baseURL: `http://127.0.0.1:${port}`,
    viewport: { width: 1400, height: 900 },
    deviceScaleFactor: 1,
    colorScheme: "light",
    // axe-core is injected as a script; the app's CSP (nonce-based) would block it
    bypassCSP: true,
  },
  webServer: {
    command: `JMAP_SERVER_URL=http://127.0.0.1:9 NEXT_TELEMETRY_DISABLED=1 node_modules/.bin/next dev --turbopack -p ${port} -H 127.0.0.1`,
    url: `http://127.0.0.1:${port}/en/ui`,
    reuseExistingServer: true,
    timeout: 600_000,
  },
});
