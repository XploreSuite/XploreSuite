// SPDX-License-Identifier: AGPL-3.0-only
// Office chrome colours: every layer around a document in Files is its theme token, in every theme and
// mode, switched at run time (no reload), in headless Chromium against a throwaway instance on 127.0.0.1.
//
//   node tests/e2e/office-colours.cjs                        # starts its own instance (tests/e2e/office-instance.py)
//   node tests/e2e/office-colours.cjs --base http://127.0.0.1:18481 --creds <credentials.env>   # a running one
//   node tests/e2e/office-colours.cjs --screens <dir>        # also screenshots each kind in calm-indigo light/dark + crisp-grid light
//
// Env: XS_TEST_BIN (server binary, default bin/xploresuite), XS_OFFICE_COLOURS_PORT (first of 10 ports,
// default 18492), XS_OFFICE_COLOURS_DIR (instance + results, default build/office-colours/<timestamp>),
// XS_PLAYWRIGHT (a node_modules/playwright folder).
//
// For Docs, Sheets and Slides (a new file of each) x the 5 themes of brand/brand.json x light/dark, the
// background of each layer is the colour most of its pixels have, compared with the token
// (brand.json themes[].colors[mode], the source of web/components/ui/theme/themes.generated.ts):
//   top bar (.xs-top)                         topBg
//   document header (xs-office-header)        surface
//   menu bar, toolbar, status bar (editor)    surface
//   desk around the page / slide (editor)     bg   (Docs and Slides; the sheet's grid fills its desk)
// The editor's layers come from its layout query, window.XploreSuiteOfficeLayout() (CSS px of the
// editor's page). A layer fails if any channel differs from the token by more than 2.
// Theme: localStorage 'xs-style' (the page's runtime re-reads it; the editor's frame gets the storage
// event); mode: the OS scheme (emulated), with the account's preference set to System first (Settings). Then, with
// the editor still open, live switches as a user makes them: the top bar's light/dark toggle, and Settings >
// Appearance in another tab (a theme, then Dark): the editor has drawn with the change within XS_OFFICE_LIVE_MS
// (default 1000 ms, timed in the editor's frame: two animation frames after its <html> took the change), of which the
// editor's own share (after the page took it) is within XS_OFFICE_EDITOR_MS (default 300 ms: a repaint), its chrome
// is then the new tokens, and the editor's page never navigates (no reload). Last, each kind at device scale factor 2: laid
// out in CSS pixels as at 1 (menu bar and toolbar heights as at 1, the frame's width and height), its canvas backing store the
// frame's size times 2. Idle (the keys elsewhere), the editor makes no WebGL draw call for 3 s. Exit 0 only if every
// layer passed; 2 = SKIP. All traffic goes to 127.0.0.1; nothing here deletes files.
'use strict';
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');
const { spawn } = require('child_process');

const ROOT = path.resolve(__dirname, '../..');
const arg = (name) => { const i = process.argv.indexOf(name); return i > 0 ? process.argv[i + 1] : undefined; };
const PW = [process.env.XS_PLAYWRIGHT, path.join(ROOT, 'build/bulwark-brand-src/node_modules/playwright'),
  path.join(ROOT, 'web/node_modules/playwright'), path.join(ROOT, 'build/bulwark-lite-src3/node_modules/playwright')]
  .find((p) => p && fs.existsSync(p));
if (!PW) { console.log('SKIP: no Playwright (set XS_PLAYWRIGHT or build the web app: tools/build-web.sh)'); process.exit(2); }
const { chromium } = require(PW);

const TOLERANCE = 2;
/** A live switch (the top bar, Settings in another tab) shows in the editor within this. */
const LIVE_MS = Number(process.env.XS_OFFICE_LIVE_MS || 1000);
/** Of that, the editor's own share (from its page taking the change until it drew with it): a repaint, not a new layout. */
const EDITOR_MS = Number(process.env.XS_OFFICE_EDITOR_MS || 300);
const OUT = process.env.XS_OFFICE_COLOURS_DIR
  || path.join(ROOT, 'build/office-colours', new Date().toISOString().replace(/[-:]/g, '').replace(/\..*/, 'Z'));
fs.mkdirSync(OUT, { recursive: true });
const SCREENS = arg('--screens');
if (SCREENS) fs.mkdirSync(SCREENS, { recursive: true });
const BRAND = JSON.parse(fs.readFileSync(path.join(ROOT, 'brand/brand.json'), 'utf8'));
const THEMES = BRAND.themes.map((t) => ({ id: t.id, colors: t.colors }));
const KINDS = ['docx', 'xlsx', 'pptx'];
const SCREEN_SET = new Set(['calm-indigo/light', 'calm-indigo/dark', 'crisp-grid/light']);

function readCreds(file) {
  const c = {};
  for (const l of fs.readFileSync(file, 'utf8').split('\n')) { const m = l.match(/^([A-Z_]+)='?(.*?)'?$/); if (m) c[m[1]] = m[2]; }
  return c;
}

async function instance() {
  if (arg('--base') && arg('--creds')) return { base: arg('--base'), creds: readCreds(arg('--creds')), stop: async () => {} };
  const child = spawn('python3', ['-I', path.join(__dirname, 'office-instance.py'), '--port-base', process.env.XS_OFFICE_COLOURS_PORT || '18492', '--run-dir', path.join(OUT, 'instance')],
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
  return { base, creds: readCreds(credsFile), stop: () => new Promise((resolve) => { child.on('exit', resolve); child.kill('SIGTERM'); setTimeout(resolve, 40000); }) };
}

// ---- PNG (8-bit RGB/RGBA, not interlaced: what Chromium's screenshots are) ----
function decodePng(buf) {
  let pos = 8, width = 0, height = 0, type = 0;
  const idat = [];
  while (pos < buf.length) {
    const len = buf.readUInt32BE(pos), name = buf.toString('latin1', pos + 4, pos + 8), data = buf.subarray(pos + 8, pos + 8 + len);
    if (name === 'IHDR') {
      width = data.readUInt32BE(0); height = data.readUInt32BE(4); type = data[9];
      if (data[8] !== 8 || (type !== 2 && type !== 6) || data[12] !== 0) throw new Error('unsupported PNG');
    } else if (name === 'IDAT') idat.push(data);
    else if (name === 'IEND') break;
    pos += 12 + len;
  }
  const bpp = type === 6 ? 4 : 3, stride = width * bpp, raw = zlib.inflateSync(Buffer.concat(idat));
  const px = Buffer.alloc(height * stride);
  for (let y = 0; y < height; y++) {
    const f = raw[y * (stride + 1)], src = raw.subarray(y * (stride + 1) + 1, (y + 1) * (stride + 1)), row = y * stride;
    for (let x = 0; x < stride; x++) {
      const a = x >= bpp ? px[row + x - bpp] : 0, b = y ? px[row - stride + x] : 0, c = x >= bpp && y ? px[row - stride + x - bpp] : 0;
      let v = src[x];
      if (f === 1) v += a; else if (f === 2) v += b; else if (f === 3) v += (a + b) >> 1;
      else if (f === 4) { const p = a + b - c, pa = Math.abs(p - a), pb = Math.abs(p - b), pc = Math.abs(p - c); v += pa <= pb && pa <= pc ? a : pb <= pc ? b : c; }
      px[row + x] = v & 255;
    }
  }
  return { width, height, bpp, px };
}

/** The colours of a page area: the most common one and the share of each (counts by 'r,g,b'). */
async function colours(page, clip) {
  const c = { x: Math.max(0, Math.round(clip.x)), y: Math.max(0, Math.round(clip.y)), width: Math.max(1, Math.round(clip.w)), height: Math.max(1, Math.round(clip.h)) };
  // A software-rendered (SwiftShader) page under load can take long over a frame: a minute, not the 30 s default.
  const img = decodePng(await page.screenshot({ clip: c, animations: 'disabled', caret: 'hide', timeout: 60000 }));
  const counts = new Map();
  for (let i = 0; i < img.px.length; i += img.bpp) {
    const k = `${img.px[i]},${img.px[i + 1]},${img.px[i + 2]}`;
    counts.set(k, (counts.get(k) || 0) + 1);
  }
  const total = img.width * img.height;
  const [top] = [...counts.entries()].sort((a, b) => b[1] - a[1]);
  return { mode: top[0].split(',').map(Number), total, counts };
}
const hexRgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
const near = (a, b) => a.every((v, i) => Math.abs(v - b[i]) <= TOLERANCE);
const hex = (c) => '#' + c.map((v) => v.toString(16).padStart(2, '0')).join('');
/** Share of the area within the tolerance of `want`. */
function share(col, want) {
  let n = 0;
  for (const [k, v] of col.counts) if (near(k.split(',').map(Number), want)) n += v;
  return n / col.total;
}

async function signIn(page, base, user, pw) {
  await page.goto(`${base}/webmail/`, { waitUntil: 'load' });
  await finishSignIn(page, user, pw);
}

/**
 * From wherever the page is, through the sign-in steps until the app is open: the app's own
 * sign-in page ("Sign in", to the server), the server's form (#password), its consent (#allow-btn).
 * A server session that is still valid skips the form. Done after 2 s in the app.
 */
async function finishSignIn(page, user, pw) {
  const deadline = Date.now() + 90000;
  let submitted = false;
  let settled = 0; // polls in a row in the app (the app redirects to its sign-in page after it loads)
  while (Date.now() < deadline) {
    const url = new URL(page.url());
    const inApp = url.pathname.startsWith('/webmail') && !url.pathname.includes('oauth') && !url.pathname.includes('/login');
    if (await page.locator('#password').isVisible().catch(() => false) && !submitted) {
      const u = page.locator('#username');
      if (await u.isVisible() && !(await u.inputValue())) await u.fill(user);
      await page.locator('#password').fill(pw);
      await page.locator('#submit-btn').click();
      submitted = true;
    } else if (await page.locator('#allow-btn').isVisible().catch(() => false)) {
      await page.locator('#allow-btn').click();
    } else if (url.pathname.includes('/login') && await page.getByRole('button', { name: /^sign in$/i }).isVisible().catch(() => false)) {
      await page.getByRole('button', { name: /^sign in$/i }).click();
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

/** Files, signed in (as office-timing.cjs). A reload that lands on the app's sign-in page signs in again (the server's session). */
async function openFiles(page, base, user, pw) {
  await page.goto(`${base}/webmail/files`, { waitUntil: 'load' });
  for (let i = 0; i < 2 && page.url().includes('/login'); i++) {
    await finishSignIn(page, user, pw);
    await page.goto(`${base}/webmail/files`, { waitUntil: 'load' });
  }
  if (page.url().includes('/login')) throw new Error(`not signed in: ${page.url()}`);
}

/** The theme and mode, as the web app's runtime and the editor's frame take a change from another tab. */
async function setTheme(page, themeId, mode) {
  await page.emulateMedia({ colorScheme: mode });
  await page.evaluate((id) => {
    localStorage.setItem('xs-style', id);
    window.dispatchEvent(new StorageEvent('storage', { key: 'xs-style', newValue: id, storageArea: localStorage }));
  }, themeId);
}

/** Waits until the page and the editor's frame show the theme and mode (<html data-xs-theme/-mode>) and it has drawn a few frames since. */
async function settle(frame, themeId, mode) {
  const shows = ([id, m]) => document.documentElement.getAttribute('data-xs-theme') === id && document.documentElement.getAttribute('data-xs-mode') === m;
  await frame.page().waitForFunction(shows, [themeId, mode], { timeout: 20000 });
  await frame.waitForFunction(shows, [themeId, mode], { timeout: 20000 });
  await frame.evaluate(() => new Promise((r) => { let n = 0; const f = () => (++n >= 10 ? r() : requestAnimationFrame(f)); requestAnimationFrame(f); }));
  await frame.page().waitForTimeout(600);
}

/** Each layer's colour against `tokens` (rows {layer, ok, got, want, token}). */
async function measure(page, frameEl, frame, kind, tokens) {
  const rows = [];
  const box = await frameEl.boundingBox();
  const layout = await frame.evaluate(() => window.XploreSuiteOfficeLayout());
  const at = (r) => ({ x: box.x + r.x, y: box.y + r.y, w: r.w, h: r.h });
  const checks = [];
  // The bar at the top of the page (the web app's .xs-top; the shared shell's bar on a page without the app), and the header.
  const box1 = (sel) => page.locator(sel).first().boundingBox({ timeout: 2000 }).catch(() => null);
  const top = await page.evaluate(() => {
    const el = document.querySelector('.xs-top') || document.querySelector('xs-bar');
    if (!el) return null;
    const r = el.getBoundingClientRect();
    return { x: r.x, y: r.y, width: r.width, height: r.height, what: `${el.tagName.toLowerCase()}.${String(el.className).split(' ').join('.')}` };
  });
  checks.push(['top bar', top && top.height > 2 && { x: top.x, y: top.y, w: top.width, h: top.height - 1 }, 'topBg']);
  const header = await box1('[data-testid=xs-office-header]');
  checks.push(['document header', header && { x: header.x, y: header.y, w: header.width, h: header.height - 1 }, 'surface']);
  for (const [name, key] of [['menuBar', 'surface'], ['toolbar', 'surface'], ['statusBar', 'surface']]) {
    checks.push([name, layout[name] && at(layout[name]), key]);
  }
  for (const [name, region, key] of checks) {
    const want = hexRgb(tokens[key]);
    if (!region || region.w < 2 || region.h < 2) { rows.push({ layer: name, ok: false, detail: 'not found' }); continue; }
    const col = await colours(page, region);
    rows.push({ layer: name, ok: near(col.mode, want), got: hex(col.mode), want: tokens[key], token: key });
  }
  // The desk: the area around the page or slide (the sheet's grid covers its own).
  if (kind !== 'xlsx') {
    const want = hexRgb(tokens.bg);
    if (!layout.desk) rows.push({ layer: 'desk', ok: false, detail: 'not found' });
    else if (kind === 'pptx') {
      // The slide fills the view but for a strip around it: the strip above the slide (the one under it holds the slide's
      // drop shadow, which shows on a light desk).
      const d = layout.desk;
      const col = await colours(page, at({ x: d.x + d.w * 0.4, y: d.y + 2, w: d.w * 0.5, h: 5 }));
      rows.push({ layer: 'desk', ok: near(col.mode, want), got: hex(col.mode), want: tokens.bg, token: 'bg' });
    } else {
      const col = await colours(page, at(layout.desk));
      const s = share(col, want);
      rows.push({ layer: 'desk', ok: s >= 0.05, got: `${(s * 100).toFixed(1)}% bg (most ${hex(col.mode)})`, want: tokens.bg, token: 'bg' });
    }
  }
  return rows;
}

/**
 * Arms a probe in the editor's frame, before a live switch: when its <html data-xs-theme/-mode> next changes (the host passes the
 * page's change on, and the engine takes it in the same task), the time of the second animation frame after it, when the editor
 * has drawn with it. Read by `paintedAt`. Screenshots cannot time this: a software-rendered capture can take seconds.
 */
async function armPaintProbe(frame) {
  // The page's own <html> too, to tell the web app's share of the time (another tab's change reaching this page) from the editor's.
  await frame.page().evaluate(() => {
    if (window.__xsPageProbe) window.__xsPageProbe.disconnect();
    window.__xsPageAt = null;
    window.__xsPageProbe = new MutationObserver(() => { window.__xsPageProbe.disconnect(); window.__xsPageAt = Date.now(); });
    window.__xsPageProbe.observe(document.documentElement, { attributes: true, attributeFilter: ['data-xs-theme', 'data-xs-mode'] });
  });
  await frame.evaluate(() => {
    if (window.__xsProbe) window.__xsProbe.disconnect();
    window.__xsPaintedAt = null;
    window.__xsProbe = new MutationObserver(() => {
      window.__xsProbe.disconnect();
      requestAnimationFrame(() => requestAnimationFrame(() => { window.__xsPaintedAt = Date.now(); }));
    });
    window.__xsProbe.observe(document.documentElement, { attributes: true, attributeFilter: ['data-xs-theme', 'data-xs-mode'] });
  });
}
const paintedAt = (frame) => frame.evaluate(() => window.__xsPaintedAt);

/**
 * After a live switch at `t0` (with `armPaintProbe` armed before it): waits until the editor's menu bar is the tokens' surface
 * (30 s at most), then measures every layer. The rows; `elapsed`, from `t0` until the editor drew with the change (the probe);
 * `onPage`, until the page's own <html> took it; and `seen`, until a screenshot showed it.
 */
async function untilMatch(page, frameEl, frame, kind, tokens, t0) {
  const want = hexRgb(tokens.surface);
  let seen;
  for (;;) {
    const box = await frameEl.boundingBox();
    const bar = (await frame.evaluate(() => window.XploreSuiteOfficeLayout())).menuBar;
    if (bar && near((await colours(page, { x: box.x + bar.x, y: box.y + bar.y, w: bar.w, h: bar.h })).mode, want)) { seen = Date.now() - t0; break; }
    if (Date.now() - t0 > 30000) break;
    await page.waitForTimeout(20);
  }
  const at = await paintedAt(frame);
  const pageAt = await page.evaluate(() => window.__xsPageAt);
  await page.waitForTimeout(300);
  return { rows: await measure(page, frameEl, frame, kind, tokens), elapsed: at == null ? Infinity : at - t0, onPage: pageAt == null ? '-' : pageAt - t0, seen };
}

/** Picks the light/dark preference in Settings > Appearance in a tab of its own (it is the account's, so it outlives the page). */
async function pickMode(ctx, base, creds, value) {
  const tab = await ctx.newPage();
  try {
    await tab.goto(`${base}/webmail/settings/appearance`, { waitUntil: 'load' });
    if (tab.url().includes('/login')) {
      await finishSignIn(tab, creds.ALICE_EMAIL, creds.ALICE_PASSWORD);
      await tab.goto(`${base}/webmail/settings/appearance`, { waitUntil: 'load' });
    }
    const choice = tab.locator(`[data-settings-section="theme"] button[data-option-value="${value}"]`);
    await choice.waitFor({ state: 'visible', timeout: 60000 });
    await choice.click();
    await tab.waitForTimeout(1500); // the account's copy is written
  } finally {
    await tab.close();
  }
}

(async () => {
  const inst = await instance();
  const gpuArgs = process.platform === 'darwin'
    ? ['--enable-unsafe-webgpu', '--enable-features=Vulkan,WebGPU', '--use-angle=metal', '--ignore-gpu-blocklist']
    : ['--disable-features=WebGPU', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'];
  const browser = await chromium.launch({ headless: !process.argv.includes('--headed'), args: gpuArgs });
  const rows = [];
  let failed = 0;
  const layoutAt1 = new Map();
  /** A new file of `kind` from Files, its editor ready: the frame's element and the frame. */
  const newEditor = async (page, kind) => {
    const button = page.locator(`[data-testid=xs-office-new-${kind}]`);
    await button.waitFor({ state: 'visible', timeout: 60000 });
    await button.click();
    await page.waitForFunction(() => ['ready', 'failed'].includes(document.querySelector('[data-testid=xs-office-editor]')?.getAttribute('data-phase')), null, { timeout: 120000 });
    if ((await page.locator('[data-testid=xs-office-editor]').getAttribute('data-phase')) === 'failed') throw new Error('the editor failed');
    const frameEl = page.locator('iframe[data-testid=xs-office-frame][data-shown="1"]');
    const frame = await (await frameEl.elementHandle()).contentFrame();
    await frame.waitForFunction(() => typeof window.XploreSuiteOfficeLayout === 'function', null, { timeout: 60000 });
    return { frameEl, frame };
  };
  /**
   * The editor's layout at device scale factor `dpr`, in CSS px: its menu bar spans the frame's width and its status bar ends at
   * the frame's bottom (within 1 px), the canvas's backing store is the frame's size times `dpr`, and (given `at1`, the layout at 1)
   * the menu bar's and toolbar's heights are as at 1 (within 1 px). Rows pushed; the layout returned.
   */
  const scaleRows = async (frame, kind, dpr, at1) => {
    const got = await frame.evaluate(() => {
      const c = [...document.querySelectorAll('canvas')].sort((a, b) => b.width * b.height - a.width * a.height)[0];
      return { w: innerWidth, h: innerHeight, dpr: devicePixelRatio, canvas: c ? [c.width, c.height] : null, layout: window.XploreSuiteOfficeLayout() };
    });
    const { menuBar, toolbar, statusBar } = got.layout;
    const label = `${kind} dpr ${dpr}`;
    const near1 = (a, b) => Math.abs(a - b) <= 1;
    rows.push({ label, layer: 'menu bar width', ok: near1(menuBar.w, got.w), got: `${menuBar.w} css px`, want: `${got.w}`, token: 'frame width' });
    rows.push({ label, layer: 'status bar bottom', ok: near1(statusBar.y + statusBar.h, got.h), got: `${statusBar.y + statusBar.h} css px`, want: `${got.h}`, token: 'frame height' });
    const backing = [Math.round(got.w * dpr), Math.round(got.h * dpr)];
    rows.push({ label, layer: 'canvas backing store', ok: !!got.canvas && near1(got.canvas[0], backing[0]) && near1(got.canvas[1], backing[1]), got: `${got.canvas}`, want: `${backing}`, token: 'frame size x dpr' });
    if (at1) {
      rows.push({ label, layer: 'menu bar height', ok: near1(menuBar.h, at1.menuBar.h), got: `${menuBar.h} css px`, want: `${at1.menuBar.h}`, token: 'at dpr 1' });
      rows.push({ label, layer: 'toolbar height', ok: near1(toolbar.h, at1.toolbar.h), got: `${toolbar.h} css px`, want: `${at1.toolbar.h}`, token: 'at dpr 1' });
    }
    return got.layout;
  };
  try {
    for (const kind of KINDS) {
      const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, colorScheme: 'light' });
      // Counts the editor's WebGL draw calls (every frame it draws makes some), for the idle check.
      await ctx.addInitScript(() => {
        const gl = globalThis.WebGL2RenderingContext && WebGL2RenderingContext.prototype;
        if (!gl) return;
        globalThis.__xsDraws = 0;
        for (const name of ['drawArrays', 'drawArraysInstanced', 'drawElements', 'drawElementsInstanced']) {
          const f = gl[name];
          gl[name] = function (...a) { globalThis.__xsDraws++; return f.apply(this, a); };
        }
      });
      const page = await ctx.newPage();
      const errors = [];
      page.on('pageerror', (e) => errors.push(e.message));
      try {
        await signIn(page, inst.base, inst.creds.ALICE_EMAIL, inst.creds.ALICE_PASSWORD);
        // The mode follows the OS (emulated below): the account's preference may still hold a pick from an earlier kind's live switches.
        await pickMode(ctx, inst.base, inst.creds, 'system');
        await openFiles(page, inst.base, inst.creds.ALICE_EMAIL, inst.creds.ALICE_PASSWORD);
        const { frameEl, frame } = await newEditor(page, kind);
        layoutAt1.set(kind, await scaleRows(frame, kind, 1, null));
        await page.mouse.move(2, 899); // no hover over the bars
        for (const theme of THEMES) {
          for (const mode of ['light', 'dark']) {
            const tokens = theme.colors[mode];
            const label = `${kind} ${theme.id} ${mode}`;
            try {
              await setTheme(page, theme.id, mode);
              await settle(frame, theme.id, mode);
              for (const r of await measure(page, frameEl, frame, kind, tokens)) rows.push({ label, ...r });
              if (SCREENS && SCREEN_SET.has(`${theme.id}/${mode}`)) {
                await page.screenshot({ path: path.join(SCREENS, `${kind}-${theme.id}-${mode}.png`) });
              }
            } catch (e) {
              rows.push({ label, layer: '*', ok: false, detail: e.message });
              await page.screenshot({ path: path.join(OUT, `${kind}-${theme.id}-${mode}-failed.png`) }).catch(() => {});
            }
          }
        }
        // Idle: with the keys elsewhere (the top bar clicked) and the pointer off the editor, the editor draws nothing (no
        // caret blink, no animation): over 3 s it makes no WebGL draw call. A count, so the machine's load can't move it.
        {
          await page.mouse.click(700, 25);
          await page.waitForTimeout(1000);
          const before = await frame.evaluate(() => globalThis.__xsDraws);
          await page.waitForTimeout(3000);
          const draws = (await frame.evaluate(() => globalThis.__xsDraws)) - before;
          rows.push({ label: `${kind} idle`, layer: 'no frames drawn', ok: typeof before === 'number' && draws === 0, got: typeof before === 'number' ? `${draws} draw calls in 3 s` : 'draw counter missing', want: '0', token: '-' });
        }
        // Live switches, as a user makes them, with the editor open (no reload): the editor's chrome is the new tokens within ~1 s.
        const navigations = [];
        page.on('framenavigated', (f) => navigations.push(f.url()));
        const tokensOf = (id, mode) => THEMES.find((t) => t.id === id).colors[mode];
        const live = async (label, t0, id, mode) => {
          const { rows: got, elapsed, onPage, seen } = await untilMatch(page, frameEl, frame, kind, tokensOf(id, mode), t0);
          const when = `page ${onPage} ms, editor drawn ${elapsed} ms, screenshot ${seen ?? '-'} ms`;
          for (const r of got) rows.push({ label: `${kind} live ${label} (${id} ${mode}, ${when})`, ...r, ok: r.ok && elapsed <= LIVE_MS && typeof onPage === 'number' && elapsed - onPage <= EDITOR_MS,
            timing: { pageMs: onPage, editorDrawnMs: elapsed, editorShareMs: typeof onPage === 'number' ? elapsed - onPage : null, screenshotMs: seen ?? null } });
          await page.screenshot({ path: path.join(OUT, `${kind}-live-${label.replace(/\W+/g, '-')}.png`) });
        };
        // (a) the top bar's light/dark toggle (the web app's, or the shared shell's, which steps through its modes): pressed until the
        // page's mode changes; the editor must follow within the time.
        await page.evaluate(() => localStorage.setItem('xs-theme', 'system'));
        const modeNow = () => page.evaluate(() => document.documentElement.getAttribute('data-xs-mode'));
        const toggle = page.locator('xs-bar [data-act="theme"], .xs-top button[aria-label="Switch to light mode"], .xs-top button[aria-label="Switch to dark mode"]').first();
        await toggle.waitFor({ state: 'visible', timeout: 10000 });
        const before = await modeNow();
        let t0 = Date.now();
        for (let i = 0; i < 3 && (await modeNow()) === before; i++) { await armPaintProbe(frame); t0 = Date.now(); await toggle.click(); await page.waitForTimeout(30); }
        const themeNow = await page.evaluate(() => document.documentElement.getAttribute('data-xs-theme'));
        await live('top bar toggle', t0, themeNow, await modeNow());
        // (b) Settings > Appearance in another tab: a theme, then dark.
        const other = await page.context().newPage();
        await other.goto(`${inst.base}/webmail/settings/appearance`, { waitUntil: 'load' });
        if (other.url().includes('/login')) {
          await finishSignIn(other, inst.creds.ALICE_EMAIL, inst.creds.ALICE_PASSWORD);
          await other.goto(`${inst.base}/webmail/settings/appearance`, { waitUntil: 'load' });
        }
        const pick = other.locator('[data-testid=xs-theme-picker] [role=radio][data-theme-id="friendly-rounded"]');
        await pick.waitFor({ state: 'visible', timeout: 60000 });
        await armPaintProbe(frame);
        t0 = Date.now();
        await pick.click();
        await live('settings theme in another tab', t0, 'friendly-rounded', await other.evaluate(() => document.documentElement.getAttribute('data-xs-mode')));
        const dark = other.locator('[data-settings-section="theme"] button[data-option-value="dark"]'); // Light / Dark / System buttons
        await armPaintProbe(frame);
        t0 = Date.now();
        await dark.click();
        await live('settings mode in another tab', t0, 'friendly-rounded', 'dark');
        await other.close();
        const reloads = navigations.filter((u) => u.includes('/office/'));
        rows.push({ label: `${kind} live`, layer: 'no reload', ok: reloads.length === 0, got: `${reloads.length} editor navigation(s)`, want: '0', token: '-' });
      } catch (e) {
        rows.push({ label: kind, layer: '*', ok: false, detail: e.message });
        await page.screenshot({ path: path.join(OUT, `${kind}-failed.png`) }).catch(() => {});
        const tabs = ctx.pages().filter((p) => p !== page); // Settings in another tab, if that is where it stopped
        for (const [i, t] of tabs.entries()) await t.screenshot({ path: path.join(OUT, `${kind}-failed-tab${i + 1}.png`) }).catch(() => {});
      }
      if (errors.length) console.log(`${kind}: page errors: ${errors.slice(0, 3).join(' | ')}`);
      await ctx.close();
    }
    // Device scale factor 2 (a Retina screen, and README screenshots): the editor is laid out in CSS pixels as at 1, not at half
    // the size and drawn twice as big (an emulated scale factor's devicePixelContentBoxSize is in CSS pixels).
    for (const kind of KINDS) {
      const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, colorScheme: 'light', deviceScaleFactor: 2 });
      const page = await ctx.newPage();
      try {
        await signIn(page, inst.base, inst.creds.ALICE_EMAIL, inst.creds.ALICE_PASSWORD);
        await openFiles(page, inst.base, inst.creds.ALICE_EMAIL, inst.creds.ALICE_PASSWORD);
        const { frame } = await newEditor(page, kind);
        await frame.page().waitForTimeout(1500);
        await scaleRows(frame, kind, 2, layoutAt1.get(kind));
        if (SCREENS && SCREEN_SET.has('calm-indigo/light')) await page.screenshot({ path: path.join(SCREENS, `${kind}-dpr2.png`), timeout: 120000 });
      } catch (e) {
        rows.push({ label: `${kind} dpr 2`, layer: '*', ok: false, detail: e.message });
        await page.screenshot({ path: path.join(OUT, `${kind}-dpr2-failed.png`), timeout: 120000 }).catch(() => {});
      }
      await ctx.close();
    }
  } finally {
    await browser.close();
    await inst.stop();
  }
  for (const r of rows) {
    const what = r.detail ? r.detail : `${r.got} (${r.token} ${r.want})`;
    console.log(`${r.ok ? 'PASS' : 'FAIL'} ${r.label} ${r.layer}: ${what}`);
    if (!r.ok) failed += 1;
  }
  fs.writeFileSync(path.join(OUT, 'results.json'), JSON.stringify({ tolerance: TOLERANCE, rows }, null, 2));
  console.log(`office-colours: ${rows.length - failed} passed, ${failed} failed; results in ${OUT}`);
  process.exit(failed ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
