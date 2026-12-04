// SPDX-License-Identifier: AGPL-3.0-only
// Screens of dev instance A in every theme: sign-in and mail for 5 themes x light/dark, and Files
// with a document open, a spreadsheet, the admin Dashboard and Settings > Appearance (default
// theme, light and dark). Headless Chromium on 127.0.0.1 only; works on macOS and Linux.
//
//   node scripts/theme-screens.cjs [--out DIR] [--only signin,mail,files,sheets,admin,appearance]
//
// Light/dark is the user's setting too, synced to the account: each browser context picks its mode
// once (first page load) and puts the account back to "system" before it closes
// (scripts/account-mode.cjs), so no run leaves an account in dark mode.
//
// Instance A: http://localhost:${XS_DEV_HTTP_PORT:-8080}, provisioned by scripts/provision-dev.py.
// Reads run/credentials.env (never prints it). Output: run/screens/<UTC timestamp>-themes/ (or
// --out), one PNG per screen and index.txt (file, page title, URL).
'use strict';
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const PW = [path.join(ROOT, 'build/bulwark-brand-src/node_modules/playwright'), path.join(ROOT, 'web/node_modules/playwright')]
  .find((p) => fs.existsSync(p));
if (!PW) { console.error('no Playwright: build the web app first (tools/build-web.sh)'); process.exit(2); }
const { chromium } = require(PW);
const { restoreSystemMode } = require('./account-mode.cjs');

const A = `http://localhost:${process.env.XS_DEV_HTTP_PORT || 8080}`;
const argOut = process.argv.indexOf('--out');
const OUT = argOut > 0 ? path.resolve(process.argv[argOut + 1])
  : path.join(ROOT, 'run/screens', new Date().toISOString().replace(/[-:]/g, '').replace(/\..*/, 'Z') + '-themes');
fs.mkdirSync(OUT, { recursive: true });
const onlyArg = process.argv.find((a) => a.startsWith('--only='));
const ONLY = onlyArg ? onlyArg.slice(7).split(',') : null;
const want = (s) => !ONLY || ONLY.includes(s);

const THEMES = JSON.parse(fs.readFileSync(path.join(ROOT, 'brand/brand.json'), 'utf8')).themes.map((t) => t.id);
const MODES = ['light', 'dark'];
const C = {};
for (const l of fs.readFileSync(path.join(ROOT, 'run/credentials.env'), 'utf8').split('\n')) {
  const m = l.match(/^([A-Z_]+)='?(.*?)'?$/); if (m) C[m[1]] = m[2];
}
const index = [];
const problems = [];

// Contexts still open, and whether they signed in (their account's mode is put back on close).
const open = new Map();
async function context(browser, theme, mode) {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, colorScheme: mode });
  await ctx.addInitScript(([t, m]) => {
    try {
      localStorage.setItem('xs-style', t);
      // the mode once, on the first load: later loads keep what the app has (the restore below)
      if (!localStorage.getItem('xs-theme-stamp')) localStorage.setItem('xs-theme', m);
    } catch (e) { /* storage off */ }
  }, [theme, mode]);
  const page = await ctx.newPage();
  page.on('pageerror', (e) => problems.push(`${theme}/${mode} ${page.url()}: page error: ${e.message}`));
  open.set(ctx, { page, signedIn: false });
  return { ctx, page };
}
// Puts the signed-in account's light/dark back to "system", then closes the context.
async function closeContext(ctx) {
  const entry = open.get(ctx);
  open.delete(ctx);
  if (entry && entry.signedIn) {
    try { await restoreSystemMode(entry.page, A); } catch (e) { problems.push(`mode not restored: ${e.message.split('\n')[0]}`); }
  }
  await ctx.close().catch(() => {});
}
async function shot(page, name) {
  await page.screenshot({ path: path.join(OUT, name + '.png') });
  const title = await page.title().catch(() => '');
  index.push(`${name}.png\t${title}\t${page.url()}`);
  console.log(`shot ${name} | ${title}`);
}
// the web app's entry hands off to the server's sign-in page (OAuth authorize)
async function toSignIn(page) {
  await page.goto(`${A}/webmail/`, { waitUntil: 'load' });
  await page.waitForSelector('#password', { state: 'visible', timeout: 30000 });
  await page.waitForTimeout(800);
}
async function signIn(page, user, pw) {
  const u = page.locator('#username');
  if (await u.isVisible() && !(await u.inputValue())) await u.fill(user);
  await page.locator('#password').fill(pw);
  await page.locator('#submit-btn').click();
  try { await page.waitForSelector('#allow-btn', { timeout: 4000 }); await page.locator('#allow-btn').click(); } catch { /* no consent */ }
  await page.waitForURL((x) => x.pathname.startsWith('/webmail') && !x.pathname.includes('oauth'), { timeout: 30000 });
  for (const entry of open.values()) if (entry.page === page) entry.signedIn = true;
  await page.waitForLoadState('load');
  await page.waitForTimeout(5000);
}
// The theme is the user's setting, synced to the account (stores/xs-theme-store): after sign-in the
// account's choice wins over localStorage, so pick it the way a user does, in Settings > Appearance.
async function pickTheme(page, theme) {
  await page.goto(`${A}/webmail/settings/appearance`, { waitUntil: 'load' });
  await page.waitForSelector('[data-testid=xs-theme-picker]', { timeout: 30000 });
  await page.locator(`[data-testid=xs-theme-picker] [data-theme-id="${theme}"]`).click();
  await page.waitForFunction((t) => document.documentElement.getAttribute('data-xs-theme') === t, theme, { timeout: 10000 });
  await page.waitForTimeout(800);
}
async function checkTheme(page, theme, mode, name) {
  const got = await page.evaluate(() => [document.documentElement.getAttribute('data-xs-theme'), document.documentElement.getAttribute('data-xs-mode')]);
  if (got[0] !== theme || got[1] !== mode) problems.push(`${name}: shows ${got[0]}/${got[1]}, wanted ${theme}/${mode}`);
}
async function editorReady(page) {
  for (let i = 0; i < 240; i++) {
    const e = page.locator('[data-testid=xs-office-editor]');
    if ((await e.count()) && (await e.getAttribute('data-phase')) === 'ready') { await page.waitForTimeout(3000); return true; }
    await page.waitForTimeout(500);
  }
  problems.push(`office editor not ready at ${page.url()}`);
  return false;
}
async function step(name, fn) {
  try { await fn(); } catch (e) { problems.push(`${name}: ${e.message.split('\n')[0]}`); console.error(`FAILED ${name}: ${e.message.split('\n')[0]}`); }
  // a step that failed half-way still puts its accounts' mode back
  finally { for (const ctx of [...open.keys()]) await closeContext(ctx); }
}

(async () => {
  // office editor: WebGPU on Metal (macOS); on a Linux server without a GPU, headless SwiftShader
  // WebGPU initialises but draws nothing, so WebGPU is off and the editor uses its WebGL2 fallback
  const gpu = process.platform === 'darwin'
    ? ['--enable-unsafe-webgpu', '--enable-features=Vulkan,WebGPU', '--use-angle=metal', '--ignore-gpu-blocklist']
    : ['--disable-features=WebGPU', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'];
  const browser = await chromium.launch({ args: gpu });

  for (const theme of THEMES) {
    for (const mode of MODES) {
      if (!want('signin') && !want('mail')) break;
      await step(`signin+mail ${theme}/${mode}`, async () => {
        const { ctx, page } = await context(browser, theme, mode);
        await toSignIn(page);
        if (want('signin')) { await checkTheme(page, theme, mode, `signin-${theme}-${mode}`); await shot(page, `signin-${theme}-${mode}`); }
        await signIn(page, C.RAHUL_EMAIL, C.RAHUL_PASSWORD);
        if (want('mail')) {
          await pickTheme(page, theme);
          await page.goto(`${A}/webmail/`, { waitUntil: 'load' });
          await page.waitForSelector('text=Welcome to XploreSuite', { timeout: 30000 });
          await page.waitForTimeout(2500);
          await checkTheme(page, theme, mode, `mail-${theme}-${mode}`);
          await shot(page, `mail-${theme}-${mode}`);
        }
        await closeContext(ctx);
      });
    }
  }

  const theme = THEMES[0];
  for (const mode of MODES) {
    if (want('files') || want('sheets')) {
      await step(`files+sheets ${mode}`, async () => {
        const { ctx, page } = await context(browser, theme, mode);
        await toSignIn(page);
        await signIn(page, C.ANITA_EMAIL, C.ANITA_PASSWORD);
        await page.goto(`${A}/webmail/files`, { waitUntil: 'load' });
        await page.getByText('Documents', { exact: true }).last().dblclick({ timeout: 30000 });
        await page.waitForTimeout(2500);
        await shot(page, `files-list-${mode}`);
        if (want('files')) {
          await page.getByText(/\.docx$/).first().dblclick();
          await editorReady(page);
          await shot(page, `files-docx-open-${mode}`);
          await page.locator('[data-testid=xs-office-back]').click();
          await page.waitForTimeout(2000);
        }
        if (want('sheets')) {
          await page.getByText(/\.xlsx$/).first().dblclick();
          await editorReady(page);
          await shot(page, `sheets-xlsx-open-${mode}`);
        }
        await closeContext(ctx);
      });
    }
    if (want('appearance')) {
      await step(`appearance ${mode}`, async () => {
        const { ctx, page } = await context(browser, theme, mode);
        await toSignIn(page);
        await signIn(page, C.RAHUL_EMAIL, C.RAHUL_PASSWORD);
        await pickTheme(page, theme);   // back to the default theme after the per-theme mail shots
        await page.waitForTimeout(700);
        await checkTheme(page, theme, mode, `settings-appearance-${mode}`);
        await shot(page, `settings-appearance-${mode}`);
        await closeContext(ctx);
      });
    }
    if (want('admin')) {
      await step(`admin ${mode}`, async () => {
        const { ctx, page } = await context(browser, theme, mode);
        // one web app: sign in through it, then open the console (as web/e2e/admin.spec.ts does)
        await toSignIn(page);
        await signIn(page, C.ADMIN_EMAIL, C.ADMIN_PASSWORD);
        await page.goto(`${A}/admin/`, { waitUntil: 'load' });
        await page.waitForURL((x) => x.pathname.startsWith('/admin'), { timeout: 30000 });
        await page.waitForTimeout(4000);
        await shot(page, `admin-home-${mode}`);
        await page.getByRole('link', { name: 'Dashboard' }).first().click({ timeout: 15000 });
        await page.waitForTimeout(6000);
        await shot(page, `admin-dashboard-${mode}`);
        await closeContext(ctx);
      });
    }
  }
  await browser.close();
  fs.writeFileSync(path.join(OUT, 'index.txt'), index.join('\n') + '\n');
  fs.writeFileSync(path.join(OUT, 'problems.txt'), problems.join('\n') + (problems.length ? '\n' : ''));
  console.log(`OUT ${OUT}\nshots ${index.length}, problems ${problems.length}`);
  for (const p of problems) console.log(`PROBLEM ${p}`);
  process.exit(problems.length ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
