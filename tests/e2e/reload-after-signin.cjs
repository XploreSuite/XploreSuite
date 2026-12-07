// SPDX-License-Identifier: AGPL-3.0-only
// Release gate: a full page reload straight after sign-in keeps the session, against the running
// dev stack instance A (http://localhost:8080, 127.0.0.1 only; provisioned by scripts/provision-dev.py).
//
//   node tests/e2e/reload-after-signin.cjs [--rates 1,4,10,20] [--runs 5]
//
// Each run is a fresh headless Chromium profile (SwiftShader, 170 ms network latency): it signs in
// as rahul, goes straight on to a full load of /webmail/files (office prefetch), stays 15 s, then
// does a full page reload and waits for Files again. This is the flow in which RC1 and RC2 could
// land on the sign-in page (the session was kept in page memory only; fixed by 6d34f4fe + c5c0b637).
// PASS: Files shows after the reload and the sign-in page never appeared.
// FAIL: the sign-in page (/login or the app's "Sign in" card) appeared at any step, or a step timed out.
// The page is starved with CDP CPU throttling (Emulation.setCPUThrottlingRate) at each rate in
// --rates, set before the first page load and kept on through the reload.
// Note: neither this throttling nor equal-priority busy loops reproduced the RC2 bug on xs-build
// (0 of 15 each, 6 Dec 2026); it is a regression check, and the unit tests in
// web/lib/__tests__/lite-tokens-store-wait.test.ts are the proof of the fix. For the release gate,
// also run it while the office-live load test runs.
// "[auth]" console lines are printed with their time since the sign-in click. Reads
// run/credentials.env without printing it. Exit 0 only if every run passed; 2 if instance A is down.
'use strict';
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '../..');
const PW = [path.join(ROOT, 'build/bulwark-brand-src/node_modules/playwright'), path.join(ROOT, 'build/bulwark-lite-src3/node_modules/playwright')]
  .find((p) => fs.existsSync(p));
if (!PW) { console.error('SKIP: no Playwright (build the web app first: tools/build-web.sh)'); process.exit(2); }
const { chromium } = require(PW);
const BASE = `http://localhost:${process.env.XS_DEV_HTTP_PORT || 8080}`;
const arg = (name, dflt) => { const i = process.argv.indexOf(name); return i > 0 ? process.argv[i + 1] : dflt; };
const RATES = arg('--rates', '1,4,10,20').split(',').map(Number).filter((n) => n >= 1);
const RUNS = Math.max(1, Number(arg('--runs', '5')));
const C = {};
for (const l of fs.readFileSync(path.join(ROOT, 'run/credentials.env'), 'utf8').split('\n')) {
  const m = l.match(/^([A-Z_]+)='?(.*?)'?$/); if (m) C[m[1]] = m[2];
}
const load = () => { try { return fs.readFileSync('/proc/loadavg', 'utf8').split(' ').slice(0, 3).join(' '); } catch { return 'n/a'; } };

async function onSignIn(page) {
  const p = new URL(page.url()).pathname;
  if (/^\/login\/?$|\/webmail\/([a-z-]+\/)?login\/?$/.test(p)) return true;
  return page.getByRole('button', { name: /^sign in$/i }).isVisible().catch(() => false);
}
async function inApp(page) {
  const p = new URL(page.url()).pathname;
  return p.startsWith('/webmail') && !/oauth|\/auth\/callback|\/login/.test(p) && !(await onSignIn(page));
}
/** Wait for Files (the new-document button); 'signin' as soon as the sign-in page shows. */
async function waitFiles(page, ms) {
  const t0 = Date.now();
  for (;;) {
    if (await onSignIn(page)) return 'signin';
    if (await page.locator('[data-testid=xs-office-new-docx]').isVisible().catch(() => false)) return 'files';
    if (Date.now() - t0 > ms) return 'timeout at ' + new URL(page.url()).pathname;
    await page.waitForTimeout(250);
  }
}

async function run(rate, label) {
  const SLOW = Math.max(1, rate / 2); // timeouts scale with the throttle
  const browser = await chromium.launch({ headless: true, args: ['--disable-features=WebGPU', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await ctx.newPage();
  const cdp = await ctx.newCDPSession(page);
  if (rate > 1) await cdp.send('Emulation.setCPUThrottlingRate', { rate });
  await cdp.send('Network.enable');
  await cdp.send('Network.emulateNetworkConditions', { offline: false, latency: 170, downloadThroughput: -1, uploadThroughput: -1 });
  const auth = [];
  let t0 = Date.now();
  const at = () => ((Date.now() - t0) / 1000).toFixed(1);
  page.on('console', (m) => { const t = m.text(); if (/\[auth\]/.test(t)) auth.push(`${at()}s ${t.slice(0, 160)}`); });
  let ok = false, detail = '';
  const steps = [];
  try {
    await page.goto(`${BASE}/webmail/`, { waitUntil: 'load', timeout: 60000 * SLOW });
    await page.waitForSelector('#password', { timeout: 60000 * SLOW });
    const u = page.locator('#username');
    if (await u.isVisible() && !(await u.inputValue())) await u.fill(C.RAHUL_EMAIL);
    await page.locator('#password').fill(C.RAHUL_PASSWORD);
    t0 = Date.now();
    await page.locator('#submit-btn').click();
    // Through consent (if asked) until the app shows; then straight on to Files, as a user would.
    const signInDeadline = Date.now() + 120000 * SLOW;
    for (;;) {
      if (await page.locator('#allow-btn').isVisible().catch(() => false)) await page.locator('#allow-btn').click().catch(() => {});
      if (await inApp(page)) break;
      if (Date.now() > signInDeadline) throw new Error(`sign-in did not reach the app: ${new URL(page.url()).pathname}`);
      await page.waitForTimeout(250);
    }
    steps.push(`in app ${at()}s`);
    await page.goto(`${BASE}/webmail/files`, { waitUntil: 'load', timeout: 60000 * SLOW });
    const files1 = await waitFiles(page, 60000 * SLOW);
    steps.push(`files ${files1} ${at()}s`);
    if (files1 !== 'files') throw new Error(`first Files load: ${files1}`);
    const stay = Date.now() + 15000;
    while (Date.now() < stay) {
      if (await onSignIn(page)) throw new Error(`sign-in page while on Files at ${at()}s`);
      await page.waitForTimeout(250);
    }
    await page.reload({ waitUntil: 'load', timeout: 60000 * SLOW });
    const files2 = await waitFiles(page, 60000 * SLOW);
    steps.push(`reload ${files2} ${at()}s`);
    if (files2 === 'files') ok = true;
    else detail = `after reload: ${files2} (${new URL(page.url()).pathname})`;
  } catch (e) { detail = 'error: ' + e.message.split('\n')[0]; }
  await browser.close();
  console.log(`${ok ? 'PASS' : 'FAIL'} ${label} cpu-throttle ${rate}x load ${load()} - ${steps.join(', ')}${detail ? ' - ' + detail : ''}`);
  for (const a of auth) console.log(`  console ${a}`);
  return ok;
}

(async () => {
  try { await fetch(`${BASE}/webmail/`); } catch (e) { console.error(`SKIP: instance A not reachable on ${BASE} (${e.message})`); process.exit(2); }
  let failed = 0, total = 0;
  for (const rate of RATES) {
    for (let i = 1; i <= RUNS; i++) { total++; if (!(await run(rate, `t${rate}-${i}`))) failed++; }
  }
  console.log(`${failed ? 'FAIL' : 'PASS'} reload-after-signin: ${total - failed}/${total} passed`);
  process.exit(failed ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(2); });
