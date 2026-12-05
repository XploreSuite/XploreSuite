// SPDX-License-Identifier: AGPL-3.0-only
// Dev aid: follow the address and editor phase after opening /webmail/files?edit=<id> directly.
'use strict';
const fs = require('fs'); const path = require('path');
const ROOT = path.resolve(__dirname, '../..');
const { chromium } = require(path.join(ROOT, 'build/bulwark-brand-src/node_modules/playwright'));
const C = {};
for (const l of fs.readFileSync(path.join(ROOT, 'run/credentials.env'), 'utf8').split('\n')) { const m = l.match(/^([A-Z_]+)='?(.*?)'?$/); if (m) C[m[1]] = m[2]; }
(async () => {
  const b = await chromium.launch({ args: ['--enable-unsafe-webgpu', '--enable-features=Vulkan,WebGPU', '--use-angle=metal', '--ignore-gpu-blocklist'] });
  const page = await b.newPage({ viewport: { width: 1440, height: 900 } });
  page.on('console', (m) => { if (m.type() === 'error') console.log('console', m.text().slice(0, 900)); });
  page.on('framenavigated', (f) => { if (f === page.mainFrame()) console.log('nav', f.url()); });
  await page.goto('http://localhost:8080/webmail/', { waitUntil: 'load' });
  await page.waitForSelector('#password');
  const u = page.locator('#username'); if (await u.isVisible() && !(await u.inputValue())) await u.fill(C.ANITA_EMAIL);
  await page.locator('#password').fill(C.ANITA_PASSWORD); await page.locator('#submit-btn').click();
  try { await page.waitForSelector('#allow-btn', { timeout: 4000 }); await page.locator('#allow-btn').click(); } catch {}
  // past the OAuth callback (/webmail/<locale>/auth/callback/) and into the mail view (its folder list)
  await page.waitForURL((x) => x.pathname.startsWith('/webmail') && !/oauth|\/auth\/callback\/?$|\/login\/?$/.test(x.pathname), { timeout: 90000 });
  await page.locator('[data-testid=folder-row]').first().waitFor({ state: 'visible', timeout: 90000 });
  await page.waitForTimeout(3000);
  await page.addInitScript(() => {
    for (const k of ['replaceState', 'pushState']) {
      const o = history[k].bind(history);
      history[k] = (s, t, u) => { console.error('HIST ' + k + ' ' + u + ' ' + (new Error().stack || '').split('\n').slice(2, 6).join(' | ')); return o(s, t, u); };
    }
    console.error('BOOT ' + location.href + ' ' + JSON.stringify(sessionStorage));
  });
  console.log('--- goto', process.argv[2]);
  await page.goto('http://localhost:8080' + process.argv[2], { waitUntil: 'load' });
  for (let i = 0; i < 10; i++) {
    await page.waitForTimeout(1500);
    const e = page.locator('[data-testid=xs-office-editor]');
    console.log(i, page.url(), (await e.count()) ? await e.getAttribute('data-phase') : null);
  }
  await b.close();
})();
