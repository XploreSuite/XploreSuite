// SPDX-License-Identifier: AGPL-3.0-only
// Screenshot every XploreSuite surface of the local dev stack (127.0.0.1 / localhost only)
// into run/screens/<UTC timestamp>/ and build side-by-side comparison sheets.
//
//   /opt/homebrew/bin/node scripts/screens.cjs [--only=name,name]
//
// Reads run/credentials.env (never prints it). Instance B's temporary wizard password is read
// from run/logs/instance-b.out. Uses the Playwright package of the webmail build copy.
'use strict';
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

const ROOT = path.resolve(__dirname, '..');
const PW_CANDIDATES = [
  path.join(ROOT, 'build/bulwark-brand-src/node_modules/playwright'),
  path.join(ROOT, 'build/bulwark-lite-src3/node_modules/playwright'),
];
const { chromium } = require(PW_CANDIDATES.find((p) => fs.existsSync(p)));

const A = `http://localhost:${process.env.XS_DEV_HTTP_PORT || 8080}`;
const B = 'http://localhost:18080';
const OUT = path.join(ROOT, 'run/screens', new Date().toISOString().replace(/[-:]/g, '').replace(/\..*/, 'Z'));
fs.mkdirSync(OUT, { recursive: true });
const only = (process.argv.find((a) => a.startsWith('--only=')) || '').slice(7).split(',').filter(Boolean);

function creds() {
  const out = {};
  for (const line of fs.readFileSync(path.join(ROOT, 'run/credentials.env'), 'utf8').split('\n')) {
    const m = line.match(/^([A-Z_]+)='?(.*?)'?$/);
    if (m) out[m[1]] = m[2];
  }
  return out;
}
function wizardPassword() {
  const log = fs.readFileSync(path.join(ROOT, 'run/logs/instance-b.out'), 'utf8');
  const all = [...log.matchAll(/password[^A-Za-z0-9]{1,10}([A-Za-z0-9]{12,})/gi)];
  return all.length ? all[all.length - 1][1] : null;
}
const C = creds();
const results = [];

async function shot(page, name, note) {
  const file = path.join(OUT, name + '.png');
  await page.screenshot({ path: file });
  const title = await page.title().catch(() => '');
  results.push({ name, file, title, url: page.url(), note });
  console.log(`shot ${name}: title="${title}" url=${page.url()}`);
}

// Stalwart's sign-in page (OAuth authorize): username (maybe prefilled), password, consent.
async function stalwartSignIn(page, user, pw, screenName) {
  await page.waitForSelector('#password', { state: 'visible', timeout: 20000 });
  await page.waitForTimeout(600);
  if (screenName) await shot(page, screenName, 'Stalwart sign-in page (shared by every part)');
  const u = page.locator('#username');
  if (await u.isVisible() && !(await u.inputValue())) await u.fill(user);
  await page.locator('#password').fill(pw);
  await page.locator('#submit-btn').click();
  try {
    await page.waitForSelector('#allow-btn', { state: 'visible', timeout: 4000 });
    await page.locator('#allow-btn').click();
  } catch { /* no consent step */ }
}

// The admin console's own first step asks for the account name, then hands off to Stalwart.
async function webuiLogin(page, base, user, pw, prefix, signInShot) {
  await page.goto(`${base}${prefix}/`, { waitUntil: 'networkidle' });
  await page.waitForSelector('#username', { timeout: 20000 });
  if (signInShot) await shot(page, signInShot, 'admin console sign-in, step 1 (account name)');
  await page.locator('#username').fill(user);
  await page.keyboard.press('Enter');
  await stalwartSignIn(page, user, pw, signInShot ? signInShot + '-2' : null);
  await page.waitForURL((u) => u.pathname.startsWith(prefix) && !u.pathname.includes('/login') && !u.pathname.includes('/oauth'), { timeout: 30000 });
  await page.waitForLoadState('networkidle');
  await page.waitForTimeout(1500);
}

async function webmailLogin(page, user, pw, signInShot) {
  await page.goto(`${A}/webmail/`, { waitUntil: 'load' });
  await page.waitForTimeout(1500);
  if (signInShot) await shot(page, signInShot, 'webmail entry (before Stalwart sign-in)');
  if (!/\/authorize|\/login/.test(page.url()) || !(await page.locator('#password').count())) {
    // Bulwark's own first screen: optional username field + sign-in button
    const field = page.locator('input[type=email], input[name=username], input[autocomplete=username]').first();
    if (await field.count() && await field.isVisible()) await field.fill(user);
    const btn = page.locator('button[type=submit], button:has-text("Sign in"), button:has-text("Continue")').first();
    if (await btn.count()) await btn.click();
  }
  await stalwartSignIn(page, user, pw, null);
  await page.waitForURL((u) => u.pathname.startsWith('/webmail') && !u.pathname.includes('oauth'), { timeout: 30000 });
  // webmail keeps a JMAP push connection open, so the network never goes idle
  await page.waitForLoadState('load');
  await page.waitForTimeout(6000);
}

const STEPS = {
  async wizard(browser) {
    const pw = wizardPassword();
    if (!pw) throw new Error('no wizard password in run/logs/instance-b.out');
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    await webuiLogin(page, B, 'admin', pw, '/admin', 'b-01-wizard-signin');
    await shot(page, 'b-02-wizard', 'first-run setup wizard (instance B, fresh data dir)');
    await page.close();
  },
  async admin(browser) {
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    await webuiLogin(page, A, C.ADMIN_EMAIL, C.ADMIN_PASSWORD, '/admin', 'a-01-admin-signin');
    await shot(page, 'a-03-admin', 'admin console after sign-in');
    await page.locator('xs-bar').locator('[data-act="apps"]').click();
    await page.waitForTimeout(300);
    await shot(page, 'a-04-admin-switcher', 'shared app switcher open in admin');
    await page.keyboard.press('Escape');
    await page.locator('xs-bar').locator('[data-act="about"]').first().click();
    await page.waitForTimeout(300);
    await shot(page, 'a-05-about', 'About & licences (credits, Powered by ibisOffice, AGPL source link)');
    await page.close();
  },
  async account(browser) {
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    await webuiLogin(page, A, C.ANITA_EMAIL, C.ANITA_PASSWORD, '/account', null);
    await shot(page, 'a-06-account', 'account self-service (anita)');
    await page.close();
  },
  async webmail(browser) {
    for (const scheme of ['light', 'dark']) {
      const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, colorScheme: scheme });
      const page = await ctx.newPage();
      await webmailLogin(page, C.RAHUL_EMAIL, C.RAHUL_PASSWORD, scheme === 'light' ? 'a-07-webmail-entry' : null);
      await shot(page, `a-08-webmail-inbox-${scheme}`, `webmail inbox (rahul), ${scheme}`);
      await ctx.close();
    }
  },
  async office(browser) {
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    await page.goto(`${A}/office/`, { waitUntil: 'load' });
    await page.waitForTimeout(12000);
    await shot(page, 'a-09-office', 'office start screen');
    await page.close();
  },
};

(async () => {
  const browser = await chromium.launch({
    args: ['--enable-unsafe-webgpu', '--enable-features=Vulkan,WebGPU', '--use-angle=metal', '--ignore-gpu-blocklist'],
  });
  for (const [name, fn] of Object.entries(STEPS)) {
    if (only.length && !only.includes(name)) continue;
    try {
      await fn(browser);
    } catch (e) {
      console.log(`FAIL ${name}: ${String(e && e.message || e).split('\n')[0]}`);
      results.push({ name, error: String(e && e.message || e).split('\n')[0] });
    }
  }
  await browser.close();
  // side-by-side sheets: the three products at the same size, and their top bars stacked
  const pick = (n) => path.join(OUT, n + '.png');
  const trio = ['a-03-admin', 'a-08-webmail-inbox-light', 'a-09-office'].map(pick).filter(fs.existsSync);
  if (trio.length >= 2) {
    try {
      execFileSync('magick', [...trio.flatMap((f) => [f, '-resize', '960x']), '+append', pick('compare-side-by-side')]);
      execFileSync('magick', [...trio.flatMap((f) => [f, '-crop', '1440x64+0+0', '+repage']), '-append', pick('compare-top-bars')]);
      console.log('compare sheets written');
    } catch (e) { console.log('compare sheets failed: ' + e.message); }
  }
  fs.writeFileSync(path.join(OUT, 'index.json'), JSON.stringify(results, null, 2));
  console.log('screens in ' + OUT);
})();
