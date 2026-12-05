#!/usr/bin/env node
// SPDX-License-Identifier: AGPL-3.0-only
//
// Photographs of the REAL running screens (our code, real data from dev instance A) for comparison
// with the design mock. Run on the build server from /home/xs/xs-ui/lib/web, never on the Mac.
//
// Two ways to run our code, pick whichever works:
//   dev server (default, --base=http://127.0.0.1:3078): next dev from this tree, JMAP_SERVER_URL =
//     instance A; start it, or leave it be when it already answers: bash ../ops/build-server/ui-real-dev.sh
//     Its first compile of each route is slow on a loaded server.
//   Lite bundle (--bundle=<zip or unpacked Stalwart-target export>): nothing compiles.
//     --server=e2e (default, for comparisons): the e2e emulator (web/e2e/support/xs-stalwart.mjs on
//       127.0.0.1:14191, or --e2e-port) seeded per run, in memory, with the mock's sample mail
//       (web/e2e/support/mock-mailbox.ts: the mock's senders, subjects and times, a 4-message
//       conversation, attachments, an invitation, a parcel notice, unread/flagged/tagged rows).
//     --server=a: a quick live check on instance A (http://localhost:8080/webmail/, its OAuth
//       sign-in, its test accounts and their few seed messages); the app's own files below /webmail,
//       /admin and /account come from the bundle by request interception; A is not changed.
//   Screen paths are the same in both (the bundle's are below /webmail).
// The server is shared and often loaded: every run puts itself in the server's test slot
// (/home/xs/bin/xs-run test, which waits for a free slot) unless it already runs inside one.
//
//   one screen:     node scripts/ui-real-shots.mjs --screen=mail-list --theme=calm-indigo --mode=light \
//                        --out=/home/xs/xs-ui/shots/real/mail-list-ci-l.png [--width=1440 --height=900] \
//                        [--clip=<css selector> | --clip=pane] [--pad=0] [--scale=1]
//   any page:       node scripts/ui-real-shots.mjs --url=/settings/appearance --wait="[data-testid=xs-theme-picker]" ...
//   mock vs real:   node scripts/ui-real-shots.mjs pair-real --screen=mail-list --theme=calm-indigo --mode=dark \
//                        --mock-selector=.list --clip=pane --out=/home/xs/xs-ui/shots/real/pair-list-ci-d.png
//                   (mock crop on the left via ui-shots.mjs mock, real screen on the right, labelled MOCK /
//                   REAL; the two halves are kept beside it as <out>.mock.png and <out>.real.png.
//                   --mock-selector is a CSS selector inside the mock (.list, .read, .side, .rail,
//                   .top); none = the whole mock.)
//   screen names:   node scripts/ui-real-shots.mjs --list
//
// Screens: mail-list, mail-reader, mail-conversation, mail-compose, mail-sidebar (SCREENS below; a new
// screen is one entry: path, the selector that says it has settled, its pane, optional steps).
// --clip=pane crops to the screen's pane (the part the mock's matching element shows).
//
// Theme and mode, the product's way: before the first load, the theme runtime's keys in
// localStorage ('xs-style' = theme id, 'xs-theme' = light|dark). The theme and the light/dark mode
// follow the account (stores/xs-theme-store, lib/xploresuite/color-mode), so after sign-in the
// account's own pick can win; then the theme is picked as a user does (Settings > Appearance) and
// the account's theme is put back at the end. The mode is always put back to "system" at the end
// (scripts/account-mode.cjs, as scripts/theme-screens.cjs does), so no run leaves the account dark.
//
// Signs in as a test account of instance A (--user=rahul|anita|admin, default rahul; passwords from
// /home/xs/xploresuite/run/credentials.env or XS_CREDENTIALS, never printed). 127.0.0.1/localhost only.
import { chromium } from "playwright";
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const require = createRequire(import.meta.url);
const { restoreSystemMode } = require(join(here, "..", "..", "scripts", "account-mode.cjs"));

// Into the server's test slot first (xs-run waits for a free one); the inner run is marked.
const XS_RUN = process.env.XS_RUN || "/home/xs/bin/xs-run";
if (!process.env.XS_REAL_SHOTS_IN_SLOT && existsSync(XS_RUN)) {
  try {
    execFileSync(XS_RUN, ["test", process.execPath, ...process.argv.slice(1)], {
      stdio: "inherit", env: { ...process.env, XS_REAL_SHOTS_IN_SLOT: "1" },
    });
    process.exit(0);
  } catch (e) {
    process.exit(typeof e.status === "number" ? e.status : 1);
  }
}

const argv = process.argv.slice(2);
const cmd = argv[0] && !argv[0].startsWith("--") ? argv.shift() : "shot";
const args = Object.fromEntries(
  argv.map((a) => {
    const m = a.match(/^--([^=]+)(?:=(.*))?$/);
    return m ? [m[1], m[2] ?? "1"] : [a, "1"];
  }),
);
// Where the app runs (see the header): the dev server (default), or a Lite bundle (--bundle=<zip>)
// on instance A's own origin (--server=a, default) or on the e2e emulator (--server=e2e).
const BUNDLE = args.bundle ? resolve(args.bundle) : null;
const SERVER = BUNDLE ? (args.server || "e2e") : "dev";
const A_ORIGIN = `http://localhost:${process.env.XS_DEV_HTTP_PORT || 8080}`;
const E2E_PORT = Number(args["e2e-port"] || 14191);
const BASE = SERVER === "a" ? A_ORIGIN : SERVER === "e2e" ? `http://127.0.0.1:${E2E_PORT}` : (args.base || "http://127.0.0.1:3078");
/** The app's mount: the bundle is served below /webmail (as Stalwart does); the dev server at the root. */
const MOUNT = BUNDLE ? "/webmail" : "";
if (BUNDLE && !["a", "e2e"].includes(SERVER)) fail(`--server is e2e (default) or a (instance A)`);
const THEMES = ["calm-indigo", "crisp-grid", "friendly-rounded", "bold-navy", "paper-ink"];
const THEME_NAMES = { "calm-indigo": "Calm Indigo", "crisp-grid": "Crisp Grid", "friendly-rounded": "Friendly Rounded", "bold-navy": "Bold Navy", "paper-ink": "Paper Ink" };
const theme = args.theme || "calm-indigo";
const mode = args.mode === "dark" ? "dark" : "light";
if (!THEMES.includes(theme)) fail(`unknown theme ${theme} (${THEMES.join(", ")})`);

// ---- screens: one entry each ---------------------------------------------------------------
// path: where it opens. ready: the selector that is there once it has settled. pane: what
// --clip=pane crops to. steps(page): what to do after it is ready (open a message, a window).
const ROW = '[data-testid="email-list-item"]';
const LIST = "main section:not([aria-label])"; // the message list column (the reader is labelled)
const READER = 'section[aria-label="Reading pane"]';
const SCREENS = {
  "mail-list": {
    path: "/mail", ready: ROW, pane: LIST,
    // the mock shows its list with the first conversation open (selected row)
    steps: (page) => openRow(page, "Rajesh Pillai"),
    note: "no app setting for: the thread count badge; the list header (mock: Inbox 12 + filter; real: select-all, search, filter, menu) and the Compose button",
  },
  "mail-sidebar": { path: "/mail", ready: '[data-testid="folder-row"]', pane: 'nav[aria-label="Folders"]' },
  "mail-reader": {
    path: "/mail", ready: ROW, pane: READER,
    steps: (page) => openRow(page, "Rajesh Pillai"),
  },
  "mail-conversation": {
    path: "/mail", ready: ROW, pane: READER,
    steps: async (page) => {
      // a thread with more than one message: a row that shows a message count
      const rows = page.locator(ROW);
      const n = await rows.count();
      let picked = -1;
      for (let i = 0; i < n && picked < 0; i++) {
        if (await rows.nth(i).locator("[data-thread-count]").count()) picked = i;
      }
      if (picked < 0) fail("no conversation with more than one message in the inbox");
      await rows.nth(picked).click();
      await page.waitForSelector('[data-testid="thread-email-row"]', { timeout: 30000 });
    },
  },
  "mail-compose": {
    path: "/mail", ready: ROW, pane: '[data-testid="email-composer"]',
    steps: async (page) => {
      await page.keyboard.press("c");
      await page.waitForSelector('[data-testid="email-composer"]', { timeout: 30000 });
    },
  },
  // later, one line each, e.g.:
  // "calendar-week": { path: "/calendar", ready: "<selector>", pane: "<selector>" },
};

/** Opens the list row whose text has `text` (else the first row) in the reading pane. */
async function openRow(page, text) {
  const row = page.locator(ROW).filter({ hasText: text });
  await ((await row.count()) ? row.first() : page.locator(ROW).first()).click();
  await page.waitForSelector(`${READER} h1, ${READER} h2, ${READER} [data-testid="thread-email-row"]`, { timeout: 60000 });
}

// The app's own list settings (stores/settings-store.ts, persisted as 'settings-storage') set to what
// the mock shows, for the seeded e2e session only (never on a real account: they would sync to it).
// --list-settings=default keeps the app's defaults.
const MOCK_LIST_SETTINGS = {
  density: "regular-no-avatars", // the mock's rows: no avatar, regular spacing
  showAttachmentChips: false,
  showTagChips: false,
  onboardingCompleted: true, // no first-run welcome card in the reading pane
  tourCompleted: true,
};
const LIST_SETTINGS = SERVER === "e2e" && args["list-settings"] !== "default" ? MOCK_LIST_SETTINGS : null;

function fail(msg) {
  console.error(`ui-real-shots: ${msg}`);
  process.exit(2);
}

function credentials() {
  const file = process.env.XS_CREDENTIALS || "/home/xs/xploresuite/run/credentials.env";
  const c = {};
  for (const l of readFileSync(file, "utf8").split("\n")) {
    const m = l.match(/^([A-Z_]+)='?(.*?)'?$/);
    if (m) c[m[1]] = m[2];
  }
  const who = (args.user || "rahul").toUpperCase();
  if (!c[`${who}_EMAIL`] || !c[`${who}_PASSWORD`]) fail(`no ${who} account in ${file}`);
  return { user: c[`${who}_EMAIL`], password: c[`${who}_PASSWORD`] };
}

const htmlTheme = (page) =>
  page.evaluate(() => [document.documentElement.getAttribute("data-xs-theme"), document.documentElement.getAttribute("data-xs-mode")]);

async function signIn(page) {
  if (BUNDLE) return signInOAuth(page);
  const { user, password } = credentials();
  await page.goto(`${BASE}/login`, { waitUntil: "domcontentloaded", timeout: 900000 });
  await page.waitForSelector("#password", { state: "visible", timeout: 180000 });
  const u = page.locator("#username");
  if ((await u.isVisible()) && !(await u.inputValue())) await u.fill(user);
  await page.locator("#password").fill(password);
  await page.locator("#password").press("Enter");
  // the first sign-in after a dev-server start compiles the auth routes: minutes on a loaded server
  try {
    await page.waitForURL((x) => !/\/login\/?$/.test(x.pathname), { timeout: 900000 });
  } catch (e) {
    const err = await page.locator('[data-testid="login-error"]').textContent().catch(() => null);
    if (args.out) await page.screenshot({ path: resolve(args.out).replace(/\.png$/, "") + ".signin-failed.png" }).catch(() => {});
    throw new Error(`sign-in did not finish${err ? `: ${err.trim()}` : ""} (still at ${page.url()})`);
  }
  await page.waitForLoadState("load");
}

// Bundle: the shipped sign-in. The app hands off to the server's own sign-in form (OAuth
// authorize), as in scripts/theme-screens.cjs (instance A) and web/e2e/support/fixtures.ts (emulator).
async function signInOAuth(page) {
  await page.goto(`${BASE}${MOUNT}/`, { waitUntil: "load", timeout: 180000 });
  if (SERVER === "e2e") {
    for (let i = 0; i < 60 && !/\/auth\/authorize$/.test(new URL(page.url()).pathname); i++) {
      const b = page.getByRole("button", { name: /^sign in$/i });
      if ((await b.isVisible().catch(() => false)) && (await b.isEnabled().catch(() => false))) await b.click().catch(() => {});
      await page.waitForTimeout(500);
    }
    await page.getByLabel("Email").fill("admin@example.test"); // the emulator's test account (e2e/support/env.ts)
    await page.getByLabel("Password").fill("xs-e2e-password");
    await page.getByRole("button", { name: /^sign in$/i }).click();
  } else {
    const { user, password } = credentials();
    await page.waitForSelector("#password", { state: "visible", timeout: 60000 });
    const u = page.locator("#username");
    if ((await u.isVisible()) && !(await u.inputValue())) await u.fill(user);
    await page.locator("#password").fill(password);
    await page.locator("#submit-btn").click();
    try { await page.waitForSelector("#allow-btn", { timeout: 4000 }); await page.locator("#allow-btn").click(); } catch { /* no consent step */ }
  }
  await page.waitForURL((x) => x.pathname.startsWith(MOUNT) && !/oauth|\/auth\/|\/login\/?$/.test(x.pathname), { timeout: 60000 });
  await page.waitForLoadState("load");
}

// Bundle on instance A: the browser talks to instance A (its sign-in, its JMAP, its data); only the
// app's own files below the mounts come from the bundle, answered as Stalwart answers them
// (scripts/lite/lib.mjs emulateStalwartRequest, with A's OAuth client id). Nothing on A changes.
async function serveBundleOnA(ctx) {
  const { emulateStalwartRequest, readZipFiles, collectZipEntries } = await import("./lite/lib.mjs");
  const { statSync } = await import("node:fs");
  const entries = statSync(BUNDLE).isFile()
    ? readZipFiles(readFileSync(BUNDLE))
    : new Map(collectZipEntries(BUNDLE).map(({ name, data }) => [name, data]));
  const live = await (await fetch(`${A_ORIGIN}/webmail/`)).text();
  const clientId = (live.match(/<meta[^>]+name="oauth-client-id"[^>]+content="([^"]*)"/) || [])[1] || "";
  const prefixes = ["/webmail", "/admin", "/account"];
  await ctx.route((u) => u.origin === A_ORIGIN && prefixes.some((p) => u.pathname === p || u.pathname.startsWith(p + "/")), (route) => {
    const r = emulateStalwartRequest({ pathname: new URL(route.request().url()).pathname, entries, prefixes, oauthClientId: clientId });
    return route.fulfill({ status: r.status, headers: r.headers, body: r.body });
  });
}

// The e2e run's clock: 11:30 IST on the latest day where that has passed, for the browser and the
// seeded mail alike, so the mock's "10:42" row is today and in the past at any hour of the run.
const SEED_NOW = (() => {
  const istNow = Date.now() + 5.5 * 3600_000;
  const day = Math.floor(istNow / 86400_000) * 86400_000;
  const at = day + 11.5 * 3600_000 <= istNow ? day : day - 86400_000;
  return at + 11.5 * 3600_000 - 5.5 * 3600_000;
})();

// Bundle on the e2e emulator (web/e2e/support/xs-stalwart.mjs), seeded in memory with the mock's
// sample mail (web/e2e/support/mock-mailbox.ts, or --seed=<module>); gone when the run ends.
async function startE2eServer() {
  const { spawn } = await import("node:child_process");
  const child = spawn(process.execPath, [join(here, "..", "e2e", "support", "xs-stalwart.mjs"), `--bundle=${BUNDLE}`, `--port=${E2E_PORT}`,
    "--prefixes=/webmail,/admin,/account", "--oauth-client-id=xploresuite-web",
    `--seed=${resolve(args.seed || join(here, "..", "e2e", "support", "mock-mailbox.ts"))}`],
    { stdio: ["ignore", "ignore", "inherit"], env: { ...process.env, XS_SEED_NOW: String(SEED_NOW), NODE_NO_WARNINGS: "1" } });
  for (let i = 0; i < 120; i++) {
    if (await fetch(`${BASE}/webmail/`).then((r) => r.ok, () => false)) return child;
    await new Promise((r) => setTimeout(r, 500));
  }
  child.kill();
  fail(`the e2e emulator did not answer on ${BASE}`);
}

// The theme as a user picks it, when the account's own pick won over 'xs-style'.
async function pickTheme(page, id) {
  await page.goto(`${BASE}${MOUNT}/settings/appearance`, { waitUntil: "domcontentloaded", timeout: 900000 });
  await page.waitForSelector("[data-testid=xs-theme-picker]", { timeout: 180000 });
  await page.locator(`[data-testid=xs-theme-picker] [data-theme-id="${id}"]`).click();
  await page.waitForFunction((t) => document.documentElement.getAttribute("data-xs-theme") === t, id, { timeout: 15000 });
  await page.waitForTimeout(2500); // the pick is sent to the account after a short delay
}

async function settle(page, ready) {
  await page.waitForSelector(ready, { timeout: 180000 });
  await page.evaluate(() => document.fonts.ready);
  // no loading skeleton left, then a quiet moment for transitions
  await page.waitForFunction(() => !document.querySelector('[data-testid="email-list-skeleton"],[data-testid="email-list-loading"],[data-testid="folders-loading"]'), null, { timeout: 60000 }).catch(() => {});
  await page.waitForTimeout(Number(args.wait_ms || 1200));
}

async function resolvePane(page, sel) {
  return page.locator(sel).first();
}

async function shoot(page, out) {
  const clip = args.clip === "pane" ? screenDef().pane : args.clip;
  if (!clip || args.clip === "1") {
    await page.screenshot({ path: out });
    return;
  }
  const loc = await resolvePane(page, clip);
  if ((await loc.count()) === 0) fail(`nothing matches --clip ${clip}`);
  const pad = Number(args.pad || 0);
  const box = await loc.boundingBox();
  await page.screenshot({
    path: out,
    clip: { x: Math.max(0, box.x - pad), y: Math.max(0, box.y - pad), width: box.width + 2 * pad, height: box.height + 2 * pad },
  });
}

function screenDef() {
  if (args.url) return { path: args.url, ready: args.wait || "body", pane: args.clip };
  const s = SCREENS[args.screen];
  if (!s) fail(`unknown screen ${args.screen}; screens: ${Object.keys(SCREENS).join(", ")} (or --url=<path> --wait=<selector>)`);
  return s;
}

async function realShot(out) {
  const screen = screenDef();
  const e2e = SERVER === "e2e" ? await startE2eServer() : null;
  const browser = await chromium.launch();
  const problems = [];
  let page;
  let signedIn = false;
  let accountTheme = null;
  try {
    const ctx = await browser.newContext({
      viewport: { width: Number(args.width || 1440), height: Number(args.height || 900) },
      deviceScaleFactor: Number(args.scale || 1),
      colorScheme: mode,
      serviceWorkers: "block", // every request through the routes below, none from a worker's cache
      timezoneId: "Asia/Kolkata", // times as the owner reads them (and as the e2e suite runs)
      locale: "en-US",
    });
    if (SERVER === "e2e") await ctx.clock.install({ time: SEED_NOW });
    if (SERVER === "a") await serveBundleOnA(ctx);
    await ctx.addInitScript(([t, m]) => {
      try {
        localStorage.setItem("xs-style", t);
        if (!localStorage.getItem("xs-theme-stamp")) localStorage.setItem("xs-theme", m);
      } catch { /* storage off */ }
    }, [theme, mode]);
    if (LIST_SETTINGS) {
      await ctx.addInitScript((settings) => {
        try {
          const stored = JSON.parse(localStorage.getItem("settings-storage") || "null");
          const state = { ...(stored?.state ?? {}), ...settings };
          localStorage.setItem("settings-storage", JSON.stringify({ state, version: stored?.version ?? 18 }));
        } catch { /* storage off */ }
      }, LIST_SETTINGS);
    }
    page = await ctx.newPage();
    page.on("pageerror", (e) => problems.push(`page error: ${e.message.split("\n")[0]}`));
    await signIn(page);
    signedIn = true;
    await page.goto(BASE + MOUNT + screen.path, { waitUntil: "domcontentloaded", timeout: 900000 });
    await settle(page, screen.ready);
    const [shownTheme] = await htmlTheme(page);
    if (shownTheme !== theme) {
      accountTheme = shownTheme;
      await pickTheme(page, theme);
      await page.goto(BASE + MOUNT + screen.path, { waitUntil: "domcontentloaded", timeout: 900000 });
      await settle(page, screen.ready);
    }
    if (screen.steps) {
      await screen.steps(page);
      await page.waitForTimeout(Number(args.wait_ms || 1200));
    }
    if (args.probe) await probe(page);
    const got = await htmlTheme(page);
    if (got[0] !== theme || got[1] !== mode) problems.push(`shows ${got[0]}/${got[1]}, wanted ${theme}/${mode}`);
    await shoot(page, out);
    console.log(out);
  } finally {
    if (page && signedIn && SERVER !== "e2e") { // the emulator forgets everything when it stops
      if (accountTheme) {
        try { await pickTheme(page, accountTheme); } catch (e) { problems.push(`theme not put back to ${accountTheme}: ${e.message.split("\n")[0]}`); }
      }
      try {
        await putModeBack(page);
      } catch (e) { problems.push(`mode not put back to system: ${e.message.split("\n")[0]}`); }
    }
    await browser.close();
    if (e2e) e2e.kill();
    for (const p of problems) console.error(`PROBLEM ${p}`);
  }
}

// The account's light/dark back to "system": through the shared bar when the page has it
// (scripts/account-mode.cjs), else as a user does in Settings > Appearance; either way only once the
// web app has sent it to the account.
async function putModeBack(page) {
  if (!page.url().startsWith(BASE + MOUNT + "/mail")) await page.goto(`${BASE}${MOUNT}/mail`, { waitUntil: "domcontentloaded", timeout: 900000 });
  const hasBar = await page.evaluate(() => typeof window.XploreSuiteShell?.setThemePreference === "function").catch(() => false);
  if (hasBar) return restoreSystemMode(page, BASE);
  await page.goto(`${BASE}${MOUNT}/settings/appearance`, { waitUntil: "domcontentloaded", timeout: 900000 });
  // Settings > Appearance > Theme: a row of buttons, the chosen one pressed (settings-section RadioGroup)
  const system = page.locator('button[data-option-value="system"]').filter({ hasText: /^\s*system\s*$/i }).first();
  await system.waitFor({ timeout: 180000 });
  if ((await system.getAttribute("aria-pressed")) === "true") return;
  const sent = page.waitForResponse((r) => {
    const body = r.request().postData() || "";
    return /\/jmap\/?$/.test(new URL(r.url()).pathname) && body.includes('"Mailbox/set"') && body.includes("settings.shard") && r.ok();
  }, { timeout: 30000 });
  await system.click();
  await sent;
}

// Prints the page's landmarks and test ids: for writing a new SCREENS entry.
async function probe(page) {
  const info = await page.evaluate(() => {
    const ids = [...new Set([...document.querySelectorAll("[data-testid]")].map((e) => e.getAttribute("data-testid")))];
    const land = [...document.querySelectorAll("main,nav,aside,header,section,[role=region],[role=navigation],[role=main],[role=complementary],[role=listbox],[role=list],[role=grid]")]
      .map((e) => { const r = e.getBoundingClientRect(); return `${e.tagName.toLowerCase()}${e.getAttribute("role") ? "[role=" + e.getAttribute("role") + "]" : ""}${e.getAttribute("aria-label") ? '[aria-label="' + e.getAttribute("aria-label") + '"]' : ""}${e.getAttribute("data-testid") ? "[data-testid=" + e.getAttribute("data-testid") + "]" : ""} ${Math.round(r.x)},${Math.round(r.y)} ${Math.round(r.width)}x${Math.round(r.height)}`; });
    return { url: location.href, ids, land };
  });
  console.log(JSON.stringify(info, null, 1));
}

async function pairReal() {
  const out = resolve(args.out);
  const stem = out.replace(/\.png$/, "");
  const real = `${stem}.real.png`;
  const mock = `${stem}.mock.png`;
  await realShot(real);
  const node = process.execPath;
  const shots = join(here, "ui-shots.mjs");
  const mockFile = args["mock-file"] || "/home/xs/xs-ui/style-options/index.html";
  const sel = args["mock-selector"];
  execFileSync(node, [shots, "mock", `--file=${mockFile}`, `--theme=${THEMES.indexOf(theme) + 1}`, `--mode=${mode}`,
    ...(sel ? [`--selector=${sel}`] : []), `--pad=${args["mock-pad"] || 0}`, "--scale=1", `--out=${mock}`], { stdio: "inherit" });
  const label = args.label || caption(sel);
  await sideBySide(mock, real, label, out);
  console.log(out);
}

// What a reviewer needs to know about a pair: screen, theme, mode, viewport, code, settings, gaps.
function caption(sel) {
  const lines = [`${args.screen || args.url} · ${THEME_NAMES[theme]} ${mode} · viewport ${args.width || 1440}x${args.height || 900} · mock ${sel || "whole page"}`];
  let code = args.commit ? `commit ${args.commit}` : "";
  if (!code && BUNDLE) {
    try {
      const meta = JSON.parse(execFileSync("unzip", ["-p", BUNDLE, "lite-build.json"], { encoding: "utf8" }));
      code = `bundle ${meta.commit !== "local" ? `commit ${meta.commit}` : meta.buildId}, built ${meta.builtAt}`;
    } catch { code = `bundle ${BUNDLE}`; }
  }
  if (!code) code = `dev server ${BASE}`;
  lines.push(`${code} · server ${SERVER === "e2e" ? "e2e emulator, mock mailbox" : SERVER === "a" ? "instance A" : "dev"} · times IST`);
  lines.push(LIST_SETTINGS
    ? `app settings: density ${LIST_SETTINGS.density}, attachment chips off, tag chips off, onboarding done`
    : "app settings: defaults");
  const note = !args.url && SCREENS[args.screen]?.note;
  if (note) lines.push(note);
  return lines.join("\n");
}

// Mock on the left, real screen on the right, each at its own pixel size, labelled.
async function sideBySide(left, right, label, out) {
  const img = (f) => `data:image/png;base64,${readFileSync(f).toString("base64")}`;
  const esc = (t) => t.replace(/[&<>]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" })[c]);
  const html = `<!doctype html><body style="margin:0;font:14px system-ui;background:#888">
<div style="display:inline-flex;gap:16px;padding:12px;align-items:flex-start">
<div style="display:flex;flex-direction:column;gap:8px">
<div style="background:#fff;padding:8px;white-space:pre-line;max-width:1400px">${esc(label)}</div>
<div style="display:flex;gap:16px;align-items:flex-start">
<figure style="margin:0;background:#fff;padding:8px"><figcaption style="margin-bottom:6px"><b>MOCK</b></figcaption><img style="display:block" src="${img(left)}"></figure>
<figure style="margin:0;background:#fff;padding:8px"><figcaption style="margin-bottom:6px"><b>REAL</b></figcaption><img style="display:block" src="${img(right)}"></figure>
</div></div></div></body>`;
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage({ viewport: { width: 3200, height: 1200 } });
    await page.setContent(html);
    await page.waitForTimeout(100);
    await page.locator("body > div").screenshot({ path: out });
  } finally {
    await browser.close();
  }
}

if (args.list) {
  console.log(Object.keys(SCREENS).join("\n"));
} else if (!args.out) {
  fail("--out=<png> is needed (see the header)");
} else {
  mkdirSync(dirname(resolve(args.out)), { recursive: true });
  const run = { shot: () => realShot(resolve(args.out)), "pair-real": pairReal }[cmd];
  if (!run) fail(`unknown command ${cmd} (shot is the default, or pair-real)`);
  run().catch((e) => {
    console.error(e);
    process.exit(1);
  });
}
