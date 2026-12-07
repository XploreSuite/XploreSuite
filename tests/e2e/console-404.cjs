// SPDX-License-Identifier: AGPL-3.0-only
// Browser check: a normal install's pages load with no 404 for the organisation appearance
// (/api/xploresuite/appearance) or the office editor (/office/...), and the page reads the
// appearance answer (200, JSON). Headless Chromium against a throwaway instance on 127.0.0.1
// (tests/e2e/office-instance.py: the same provisioning as the protocol e2e). The sign-in page
// (/login, signed out) must get 204 from /logo: no custom logo, no redirect to /logo/, no 404, and
// show the brand's default logo (span.xs-logo in #logo-wrap, its image loaded) with no broken image
// (screenshot login.png).
//
//   node tests/e2e/console-404.cjs
//
// Env: XS_TEST_BIN (server binary), XS_CONSOLE404_PORT (first of 10 ports, default 18582),
// XS_CONSOLE404_DIR (instance + results, default build/console-404/<timestamp>), XS_PLAYWRIGHT.
// Visits the sign-in page signed out, then Mail, Files, Calendar and Settings signed in as alice.
// Every 404 (network response or console message) is listed in results.json; the run fails on a
// 404 for the paths above, or if the appearance was never read. Exit 0 pass, 1 fail, 2 skip.
// Nothing here deletes files; all traffic goes to 127.0.0.1.
'use strict';
const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');

const ROOT = path.resolve(__dirname, '../..');
const PW = [process.env.XS_PLAYWRIGHT, path.join(ROOT, 'build/bulwark-brand-src/node_modules/playwright'),
  path.join(ROOT, 'web/node_modules/playwright')].find((p) => p && fs.existsSync(p));
if (!PW) { console.log('SKIP: no Playwright (set XS_PLAYWRIGHT)'); process.exit(2); }
const { chromium } = require(PW);

const OUT = process.env.XS_CONSOLE404_DIR
  || path.join(ROOT, 'build/console-404', new Date().toISOString().replace(/[-:]/g, '').replace(/\..*/, 'Z'));
fs.mkdirSync(OUT, { recursive: true });
const WATCHED = [/^\/api\/xploresuite\/appearance(\/|$)/, /^\/office(\/|$)/, /^\/logo(\/|$)/];

function readCreds(file) {
  const c = {};
  for (const l of fs.readFileSync(file, 'utf8').split('\n')) { const m = l.match(/^([A-Z_]+)='?(.*?)'?$/); if (m) c[m[1]] = m[2]; }
  return c;
}

async function instance() {
  const child = spawn('python3', ['-I', path.join(__dirname, 'office-instance.py'), '--port-base',
    process.env.XS_CONSOLE404_PORT || '18582', '--run-dir', path.join(OUT, 'instance')],
  { stdio: ['ignore', 'pipe', 'inherit'], env: process.env });
  const line = await new Promise((resolve) => {
    let buf = '';
    child.stdout.on('data', (d) => { buf += d; const m = buf.match(/^(READY|SKIP|FAIL).*$/m); if (m) resolve(m[0]); });
    child.on('exit', () => resolve(buf.trim().split('\n').pop() || 'FAIL: the instance exited'));
  });
  if (!line.startsWith('READY')) {
    child.kill('SIGTERM');
    console.log(line.startsWith('SKIP') ? line : `FAIL instance: ${line}`);
    process.exit(line.startsWith('SKIP') ? 2 : 1);
  }
  const [, base, credsFile] = line.split(' ');
  return { base, creds: readCreds(credsFile),
    stop: () => new Promise((r) => { child.on('exit', r); child.kill('SIGTERM'); setTimeout(r, 40000); }) };
}

const appSignInCard = (page) => page.locator('button:not(#submit-btn)').filter({ hasText: /^\s*sign in\s*$/i });

/** Through the app's sign-in card, the server's form and its consent, until the app is open for 2 s. */
async function finishSignIn(page, user, pw) {
  const deadline = Date.now() + 90000;
  let submitted = false; let settled = 0; let clicked = 0;
  while (Date.now() < deadline) {
    const url = new URL(page.url());
    const card = await appSignInCard(page).first().isVisible().catch(() => false);
    const inApp = url.pathname.startsWith('/webmail') && !/oauth|\/auth\/callback|\/login/.test(url.pathname) && !card;
    if (!submitted && await page.locator('#password').isVisible().catch(() => false)) {
      const u = page.locator('#username');
      if (await u.isVisible() && !(await u.inputValue())) await u.fill(user);
      await page.locator('#password').fill(pw);
      await page.locator('#submit-btn').click();
      submitted = true;
    } else if (await page.locator('#allow-btn').isVisible().catch(() => false)) {
      await page.locator('#allow-btn').click();
    } else if (card && Date.now() - clicked > 15000) {
      await appSignInCard(page).first().click({ timeout: 5000 }).catch(() => {});
      clicked = Date.now();
    } else if (inApp) {
      if (++settled >= 8) return;
      await page.waitForTimeout(250);
      continue;
    }
    settled = 0;
    await page.waitForTimeout(250);
  }
  throw new Error(`sign-in did not finish: ${page.url()}`);
}

(async () => {
  const inst = await instance();
  const browser = await chromium.launch();
  const notFound = []; const appearance = []; const logo = []; const visited = [];
  let loginLogo = null;
  let failed = false;
  try {
    const context = await browser.newContext();
    const page = await context.newPage();
    page.on('response', (r) => {
      const u = new URL(r.url());
      if (u.pathname === '/api/xploresuite/appearance') {
        appearance.push({ status: r.status(), type: r.headers()['content-type'] || '', page: page.url() });
      }
      if (u.pathname === '/logo' || u.pathname === '/logo/') logo.push({ path: u.pathname + u.search, status: r.status(), page: page.url() });
      if (r.status() === 404) notFound.push({ kind: 'response', method: r.request().method(), path: u.pathname, page: page.url() });
    });
    page.on('console', (m) => {
      if (/\b404\b/.test(m.text())) {
        const loc = m.location() && m.location().url ? new URL(m.location().url).pathname : '';
        notFound.push({ kind: 'console', text: m.text().slice(0, 300), path: loc, page: page.url() });
      }
    });
    await page.goto(`${inst.base}/webmail/`, { waitUntil: 'load' });
    await page.waitForTimeout(3000);
    visited.push(`${page.url()} (signed out)`);
    // The sign-in page's logo: the brand's default (span.xs-logo, written into ui.js by
    // tools/brand_targets/stalwart.py) in #logo-wrap with its image loaded, and no broken image anywhere.
    loginLogo = await page.evaluate(() => {
      const wrap = document.getElementById('logo-wrap');
      const imgs = Array.from(document.images).map((i) => ({ src: i.currentSrc || i.src, ok: i.complete && i.naturalWidth > 0 }));
      const mark = wrap && wrap.querySelector('.xs-logo img');
      return { found: !!wrap, brandDefault: !!(wrap && wrap.querySelector('.xs-logo')), markLoaded: !!(mark && mark.complete && mark.naturalWidth > 0), broken: imgs.filter((i) => !i.ok) };
    });
    await page.screenshot({ path: path.join(OUT, 'login.png') });
    await finishSignIn(page, inst.creds.ALICE_EMAIL, inst.creds.ALICE_PASSWORD);
    for (const p of ['/webmail/', '/webmail/files', '/webmail/calendar', '/webmail/settings']) {
      await page.goto(inst.base + p, { waitUntil: 'load' });
      if (page.url().includes('/login') || await appSignInCard(page).first().isVisible().catch(() => false)) {
        await finishSignIn(page, inst.creds.ALICE_EMAIL, inst.creds.ALICE_PASSWORD);
        await page.goto(inst.base + p, { waitUntil: 'load' });
      }
      await page.waitForTimeout(4000);
      visited.push(page.url());
    }
    await page.screenshot({ path: path.join(OUT, 'last-page.png') });
  } catch (e) {
    console.log(`FAIL: ${e.message}`);
    failed = true;
  } finally {
    await browser.close();
    await inst.stop();
  }
  const watched404 = notFound.filter((n) => WATCHED.some((re) => re.test(n.path)) || /appearance|\/office\/|\/logo/.test(n.text || ''));
  const read = appearance.filter((a) => a.status === 200 && a.type.startsWith('application/json'));
  const results = { visited, appearance, logo, loginLogo, notFound, watched404 };
  fs.writeFileSync(path.join(OUT, 'results.json'), JSON.stringify(results, null, 2));
  for (const v of visited) console.log(`visited ${v}`);
  console.log(`appearance requests: ${appearance.length} (${appearance.map((a) => a.status).join(', ') || 'none'})`);
  console.log(`logo requests: ${logo.length} (${logo.map((l) => `${l.path} ${l.status}`).join(', ') || 'none'})`);
  console.log(`404s on the page: ${notFound.length} in all, ${watched404.length} for /api/xploresuite/appearance, /office/ or /logo`);
  for (const n of notFound) console.log(`  404 ${n.kind} ${n.method || ''} ${n.path} ${n.text || ''}`.replace(/\s+$/, ''));
  if (!read.length) { console.log('FAIL: the page never read /api/xploresuite/appearance (200, application/json)'); failed = true; }
  if (!logo.some((l) => l.status === 204 && l.page.includes('/login'))) { console.log('FAIL: the sign-in page did not get 204 (no custom logo) from /logo'); failed = true; }
  console.log(`sign-in logo: ${JSON.stringify(loginLogo)} (screenshot ${path.join(OUT, 'login.png')})`);
  if (!loginLogo || !loginLogo.brandDefault || !loginLogo.markLoaded || loginLogo.broken.length) { console.log('FAIL: the sign-in page does not show the default logo, or shows a broken image'); failed = true; }
  if (watched404.length) failed = true;
  console.log(`console-404: ${failed ? 'FAIL' : 'PASS'} (results ${path.join(OUT, 'results.json')})`);
  process.exit(failed ? 1 : 0);
})();
