// SPDX-License-Identifier: AGPL-3.0-only
// Put the light/dark preference of dev instance A's accounts (anita, rahul, admin) back to
// "system": sign in each in a fresh headless browser, pick "system" the way a user does (the
// shared bar) and wait until the web app has sent it to the account (scripts/account-mode.cjs).
// For after test or screenshot runs that left an account in light or dark.
//
//   node scripts/reset-account-modes.cjs
//
// Reads run/credentials.env (never prints it). 127.0.0.1 only. Exit status 1 if any account failed.
'use strict';
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const PW = [path.join(ROOT, 'build/bulwark-brand-src/node_modules/playwright'), path.join(ROOT, 'web/node_modules/playwright')]
  .find((p) => fs.existsSync(p));
const { chromium } = require(PW);
const { restoreSystemMode } = require('./account-mode.cjs');

const A = `http://localhost:${process.env.XS_DEV_HTTP_PORT || 8080}`;
const C = {};
for (const l of fs.readFileSync(path.join(ROOT, 'run/credentials.env'), 'utf8').split('\n')) {
  const m = l.match(/^([A-Z0-9_]+)=(.*)$/);
  if (m) C[m[1]] = m[2].replace(/^['"]|['"]$/g, '');
}

async function signIn(page, user, pw) {
  await page.goto(`${A}/webmail/`, { waitUntil: 'load' });
  await page.waitForSelector('#password', { timeout: 30000 });
  const u = page.locator('#username');
  if (await u.isVisible() && !(await u.inputValue())) await u.fill(user);
  await page.locator('#password').fill(pw);
  await page.locator('#submit-btn').click();
  try { await page.waitForSelector('#allow-btn', { timeout: 4000 }); await page.locator('#allow-btn').click(); } catch { /* no consent */ }
  await page.waitForURL((x) => x.pathname.startsWith('/webmail') && !x.pathname.includes('oauth'), { timeout: 30000 });
  await page.waitForLoadState('load');
}

(async () => {
  const browser = await chromium.launch();
  let failed = 0;
  for (const who of ['ANITA', 'RAHUL', 'ADMIN']) {
    const user = C[`${who}_EMAIL`];
    const pw = C[`${who}_PASSWORD`];
    if (!user || !pw) { console.error(`${who.toLowerCase()}: no credentials in run/credentials.env`); failed++; continue; }
    const ctx = await browser.newContext();
    const page = await ctx.newPage();
    try {
      await signIn(page, user, pw);
      let note = '';
      try {
        await restoreSystemMode(page, A);
      } catch (e) {
        // Picking "system" when it is already the preference changes nothing, so nothing is sent.
        // This context is fresh: what it holds came from the account, so "system" here is the account's.
        await page.goto(`${A}/webmail/`, { waitUntil: 'load' });
        await page.waitForTimeout(5000);
        if (await page.evaluate(() => localStorage.getItem('xs-theme')) !== 'system') throw e;
        note = ' (already; nothing to send)';
      }
      const pref = await page.evaluate(() => localStorage.getItem('xs-theme'));
      console.log(`${who.toLowerCase()}: light/dark = ${pref}${note}`);
      if (pref !== 'system') failed++;
    } catch (e) {
      console.error(`${who.toLowerCase()}: ${e.message.split('\n')[0]}`);
      failed++;
    } finally {
      await ctx.close();
    }
  }
  await browser.close();
  process.exit(failed ? 1 : 0);
})();
