// SPDX-License-Identifier: AGPL-3.0-only
// Screenshot the standalone office editor pages (Docs, Sheets, Slides) of the local dev stack
// (localhost only) into run/screens/<UTC timestamp>-<label>/, light and dark.
//
//   /opt/homebrew/bin/node scripts/office-screens.cjs <label> [base path, default /office/?standalone=1&new=]
'use strict';
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const PW = [path.join(ROOT, 'build/bulwark-brand-src/node_modules/playwright'), path.join(ROOT, 'build/bulwark-lite-src3/node_modules/playwright')]
  .find((p) => fs.existsSync(p));
const { chromium } = require(PW);
const label = process.argv[2] || 'office';
const base = process.argv[3] || '/office/?new=';
const OUT = path.join(ROOT, 'run/screens', new Date().toISOString().replace(/[-:]/g, '').replace(/\..*/, 'Z') + '-' + label);
fs.mkdirSync(OUT, { recursive: true });

(async () => {
  const browser = await chromium.launch({
    args: ['--enable-unsafe-webgpu', '--enable-features=Vulkan,WebGPU', '--use-angle=metal', '--ignore-gpu-blocklist'],
  });
  for (const scheme of ['light', 'dark']) {
    const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, colorScheme: scheme });
    await ctx.addInitScript((s) => { try { localStorage.setItem('xs-theme', s); } catch (e) {} }, scheme);
    const page = await ctx.newPage();
    for (const [ext, name] of [['docx', 'docs'], ['xlsx', 'sheets'], ['pptx', 'slides']]) {
      await page.goto(`http://localhost:8080${base}${ext}`, { waitUntil: 'load' });
      await page.waitForTimeout(25000);
      const file = path.join(OUT, `${name}-${scheme}.png`);
      await page.screenshot({ path: file });
      console.log(file, '|', await page.title());
    }
    await ctx.close();
  }
  await browser.close();
})().catch((e) => { console.error(e); process.exit(1); });
