// SPDX-License-Identifier: AGPL-3.0-only
// Exploratory probe (dev aid): sign in as anita on instance A, open Files, open the sample .docx.
'use strict';
const fs = require('fs');
const path = require('path');
const ROOT = path.resolve(__dirname, '../..');
const { chromium } = require(path.join(ROOT, 'build/bulwark-brand-src/node_modules/playwright'));
const OUT = path.join(ROOT, 'build/office-probe', String(Date.now()));
fs.mkdirSync(OUT, { recursive: true });
const C = {};
for (const l of fs.readFileSync(path.join(ROOT, 'run/credentials.env'), 'utf8').split('\n')) {
  const m = l.match(/^([A-Z_]+)='?(.*?)'?$/); if (m) C[m[1]] = m[2];
}
(async () => {
  const browser = await chromium.launch({ args: ['--enable-unsafe-webgpu', '--enable-features=Vulkan,WebGPU', '--use-angle=metal', '--ignore-gpu-blocklist'] });
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  page.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') console.log('console', m.type(), m.text().slice(0, 300)); });
  page.on('pageerror', (e) => console.log('pageerror', e.message.slice(0, 300)));
  await page.goto('http://localhost:8080/webmail/', { waitUntil: 'load' });
  await page.waitForSelector('#password', { timeout: 30000 });
  const u = page.locator('#username');
  if (await u.isVisible() && !(await u.inputValue())) await u.fill(C.ANITA_EMAIL);
  await page.locator('#password').fill(C.ANITA_PASSWORD);
  await page.locator('#submit-btn').click();
  try { await page.waitForSelector('#allow-btn', { timeout: 4000 }); await page.locator('#allow-btn').click(); } catch {}
  // past the OAuth callback (/webmail/<locale>/auth/callback/) and into the mail view (its folder list)
  await page.waitForURL((x) => x.pathname.startsWith('/webmail') && !/oauth|\/auth\/callback\/?$|\/login\/?$/.test(x.pathname), { timeout: 90000 });
  await page.locator('[data-testid=folder-row]').first().waitFor({ state: 'visible', timeout: 90000 });
  await page.waitForTimeout(4000);
  const step = process.argv[2] || 'files';
  if (step === 'home') {
    await page.goto('http://localhost:8080/webmail/files?office=docs');
    await page.waitForTimeout(6000);
    await page.screenshot({ path: path.join(OUT, 'home.png') });
  } else {
    await page.goto('http://localhost:8080/webmail/files');
    await page.waitForTimeout(5000);
    await page.screenshot({ path: path.join(OUT, 'files.png') });
    await page.getByText('Documents', { exact: true }).first().dblclick();
    await page.waitForTimeout(3000);
    await page.screenshot({ path: path.join(OUT, 'documents.png') });
    await page.getByText(/Elementary school template/).first().dblclick();
    for (let i = 0; i < 8; i++) {
      await page.waitForTimeout(5000);
      const ed = page.locator('[data-testid=xs-office-editor]');
      const st = (await ed.count()) ? await ed.getAttribute('data-phase') : 'none';
      console.log('t', i, 'phase', st, 'title', await page.title(), page.url());
      if (st === 'ready' || st === 'failed') break;
    }
    await page.screenshot({ path: path.join(OUT, 'editor.png') });
  }
  console.log('OUT', OUT);
  await browser.close();
})().catch((e) => { console.error(e); process.exit(1); });
