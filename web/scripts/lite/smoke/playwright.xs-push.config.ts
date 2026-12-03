// SPDX-FileCopyrightText: 2026 XploreSuite contributors
// SPDX-License-Identifier: AGPL-3.0-only
import { defineConfig } from "@playwright/test";

// XploreSuite direct Web Push, in a real Chromium: the Stalwart bundle (any build; run from the
// directory holding bulwark-lite-stalwart.zip) served by serve.mjs --stalwart on 127.0.0.1, its
// xs-sw.js registered under /webmail, and pushes delivered over CDP
// (ServiceWorker.deliverPushMessage) instead of a push service. Nothing leaves the machine.
//
//   npx playwright test -c scripts/lite/smoke/playwright.xs-push.config.ts
const port = Number(process.env.XS_PUSH_SMOKE_PORT || 4191);
export const xsPushOrigin = `http://127.0.0.1:${port}`;

export default defineConfig({
  testDir: ".",
  testMatch: /xs-push\.spec\.ts$/,
  timeout: 60_000,
  reporter: "list",
  use: { baseURL: xsPushOrigin, locale: "en-US", trace: "retain-on-failure" },
  // The full Chromium build (new headless): the headless shell always denies notifications.
  projects: [{ name: "chromium", use: { browserName: "chromium", channel: "chromium" } }],
  webServer: [
    {
      command: `node scripts/lite/serve.mjs ${process.env.XS_PUSH_SMOKE_ZIP || "bulwark-lite-stalwart.zip"} ${port} --stalwart=/webmail`,
      url: `${xsPushOrigin}/webmail/xs-sw.js`,
      reuseExistingServer: false,
      cwd: process.cwd(),
    },
  ],
});
