// SPDX-License-Identifier: AGPL-3.0-only
// Screens of the office-in-Files integration on dev instance A (localhost:8080 only), light and
// dark, into run/screens/<UTC timestamp>-integration/, with each page's document.title in
// titles.txt (headless Chromium has no visible tab strip).
//
//   /opt/homebrew/bin/node scripts/office-integration-screens.cjs
//
// Each browser context picks its light/dark mode once (first page load); light/dark is synced to
// the account, so each puts the account back to "system" before it closes (scripts/account-mode.cjs).
'use strict';
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const PW = [path.join(ROOT, 'build/bulwark-brand-src/node_modules/playwright'), path.join(ROOT, 'build/bulwark-lite-src3/node_modules/playwright')]
  .find((p) => fs.existsSync(p));
const { chromium } = require(PW);
const { restoreSystemMode } = require('./account-mode.cjs');
const A = 'http://localhost:8080';
const OUT = path.join(ROOT, 'run/screens', new Date().toISOString().replace(/[-:]/g, '').replace(/\..*/, 'Z') + '-integration');
fs.mkdirSync(OUT, { recursive: true });
const C = {};
for (const l of fs.readFileSync(path.join(ROOT, 'run/credentials.env'), 'utf8').split('\n')) {
  const m = l.match(/^([A-Z_]+)='?(.*?)'?$/); if (m) C[m[1]] = m[2];
}
const titles = [];

async function signIn(page, user, pw) {
  await page.goto(`${A}/webmail/`, { waitUntil: 'load' });
  await page.waitForSelector('#password', { timeout: 30000 });
  const u = page.locator('#username');
  if (await u.isVisible() && !(await u.inputValue())) await u.fill(user);
  await page.locator('#password').fill(pw);
  await page.locator('#submit-btn').click();
  try { await page.waitForSelector('#allow-btn', { timeout: 4000 }); await page.locator('#allow-btn').click(); } catch { /* no consent */ }
  await page.waitForURL((x) => x.pathname.startsWith('/webmail') && !x.pathname.includes('oauth'), { timeout: 30000 });
  await page.waitForTimeout(3000);
}
async function shot(page, name) {
  await page.screenshot({ path: path.join(OUT, name + '.png') });
  const t = await page.title();
  titles.push(`${name}.png\t${t}`);
  console.log(name, '|', t);
}
async function editorReady(page) {
  for (let i = 0; i < 240; i++) {
    const e = page.locator('[data-testid=xs-office-editor]');
    if ((await e.count()) && (await e.getAttribute('data-phase')) === 'ready') { await page.waitForTimeout(3000); return; }
    await page.waitForTimeout(500);
  }
  throw new Error('editor not ready');
}

(async () => {
  const browser = await chromium.launch({ args: ['--enable-unsafe-webgpu', '--enable-features=Vulkan,WebGPU', '--use-angle=metal', '--ignore-gpu-blocklist'] });
  for (const scheme of ['light', 'dark']) {
    const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, colorScheme: scheme });
    await ctx.addInitScript((s) => { try { if (!localStorage.getItem('xs-theme-stamp')) localStorage.setItem('xs-theme', s); } catch (e) { /* private mode */ } }, scheme);
    const page = await ctx.newPage();
    try {
      await signIn(page, C.ANITA_EMAIL, C.ANITA_PASSWORD);
      await page.goto(`${A}/webmail/files`, { waitUntil: 'load' });
      await page.getByText('Documents', { exact: true }).last().dblclick({ timeout: 30000 });
      await page.waitForTimeout(2500);
      await shot(page, `files-office-files-${scheme}`);
      await page.getByText('Elementary school template.docx').first().dblclick();
      await editorReady(page);
      await shot(page, `docx-open-in-shell-${scheme}`);
      await page.locator('[data-testid=xs-office-back]').click();
      await page.waitForTimeout(2000);
      await page.getByText('Features sample.xlsx').first().dblclick();
      await editorReady(page);
      await shot(page, `xlsx-open-in-shell-${scheme}`);
      await page.locator('[data-testid=xs-office-back]').click();
      await page.waitForTimeout(1500);
      await page.goto(`${A}/webmail/files?office=docs`, { waitUntil: 'load' });
      await page.waitForTimeout(5000);
      await shot(page, `office-start-view-docs-${scheme}`);
    } finally {
      await restoreSystemMode(page, A).catch((e) => console.error('PROBLEM', e.message));
      await ctx.close();
    }

    // mail as rahul (an unread welcome message): one logo, unread count in the title
    const mctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, colorScheme: scheme });
    await mctx.addInitScript((s) => { try { if (!localStorage.getItem('xs-theme-stamp')) localStorage.setItem('xs-theme', s); } catch (e) { /* private mode */ } }, scheme);
    const mpage = await mctx.newPage();
    try {
      await signIn(mpage, C.RAHUL_EMAIL, C.RAHUL_PASSWORD);
      await mpage.waitForTimeout(3000);
      await shot(mpage, `mail-inbox-${scheme}`);
      await mpage.goto(`${A}/webmail/settings`, { waitUntil: 'load' });
      await mpage.waitForTimeout(2500);
      const about = mpage.getByText('About', { exact: true }).first();
      if (await about.count()) { await about.click(); await mpage.waitForTimeout(1500); }
      await shot(mpage, `webmail-settings-about-${scheme}`);
    } finally {
      await restoreSystemMode(mpage, A).catch((e) => console.error('PROBLEM', e.message));
      await mctx.close();
    }
  }
  await browser.close();
  fs.writeFileSync(path.join(OUT, 'titles.txt'), titles.join('\n') + '\n');
  console.log('OUT', OUT);
})().catch((e) => { console.error(e); process.exit(1); });
