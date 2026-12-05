// SPDX-License-Identifier: AGPL-3.0-only
// Office timing test: how long "New -> Document / Spreadsheet / Presentation" takes until the new
// file is editable, in headless Chromium with 170 ms of simulated network latency (an SSH tunnel /
// a far server), against a throwaway XploreSuite instance on 127.0.0.1.
//
//   node tests/e2e/office-timing.cjs                       # starts its own instance (tests/e2e/office-instance.py)
//   node tests/e2e/office-timing.cjs --base http://127.0.0.1:18482 --creds <credentials.env>   # a running one
//
// Env: XS_TEST_BIN (server binary, default bin/xploresuite), XS_OFFICE_TIMING_PORT (first of 10
// ports, default 18482), XS_OFFICE_TIMING_DIR (instance + results folder, default
// build/office-timing/<timestamp>), XS_OFFICE_LATENCY_MS (default 170), XS_PLAYWRIGHT (a
// node_modules/playwright folder).
//
// For each of docx, xlsx, pptx, in a fresh browser context (empty cache, signed in, Files open):
//   cold: the first New of the page;  warm: a second New in the same page (after Save and Back).
// Measured from the click (performance marks of the web app, xs-office:<step>):
//   row       the new file's row is in Files ("Creating…")
//   jmap      the server made the file (one JMAP request)
//   editor    the warm editor is ready for the document
//   loaded    the document is shown in the editor, the header names it
//   editable  a typed character landed (the editor reports unsaved changes)
// plus the requests and bytes over the network from the click to editable. Targets: cold < 5 s,
// warm < 2 s (click -> editable). Exit 0 only if every run is under its target; 2 = SKIP.
// The build server has no GPU: the editor draws with SwiftShader (software WebGL2), which is in
// the numbers. Nothing here deletes files; all traffic goes to 127.0.0.1.
'use strict';
const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');

const ROOT = path.resolve(__dirname, '../..');
const arg = (name) => { const i = process.argv.indexOf(name); return i > 0 ? process.argv[i + 1] : undefined; };
const PW = [process.env.XS_PLAYWRIGHT, path.join(ROOT, 'build/bulwark-brand-src/node_modules/playwright'),
  path.join(ROOT, 'web/node_modules/playwright'), path.join(ROOT, 'build/bulwark-lite-src3/node_modules/playwright')]
  .find((p) => p && fs.existsSync(p));
if (!PW) { console.log('SKIP: no Playwright (set XS_PLAYWRIGHT or build the web app: tools/build-web.sh)'); process.exit(2); }
const { chromium } = require(PW);

const LATENCY = Number(process.env.XS_OFFICE_LATENCY_MS || 170);
const TARGET = { cold: 5000, warm: 2000 };
const OUT = process.env.XS_OFFICE_TIMING_DIR
  || path.join(ROOT, 'build/office-timing', new Date().toISOString().replace(/[-:]/g, '').replace(/\..*/, 'Z'));
fs.mkdirSync(OUT, { recursive: true });
const MOD = process.platform === 'darwin' ? 'Meta' : 'Control';
const LABEL = { docx: 'Document', xlsx: 'Spreadsheet', pptx: 'Presentation' };

function readCreds(file) {
  const c = {};
  for (const l of fs.readFileSync(file, 'utf8').split('\n')) { const m = l.match(/^([A-Z_]+)='?(.*?)'?$/); if (m) c[m[1]] = m[2]; }
  return c;
}

/** Our own instance (office-instance.py), or the one named on the command line. */
async function instance() {
  if (arg('--base') && arg('--creds')) return { base: arg('--base'), creds: readCreds(arg('--creds')), stop: async () => {} };
  const runDir = path.join(OUT, 'instance');
  const child = spawn('python3', ['-I', path.join(__dirname, 'office-instance.py'), '--port-base', process.env.XS_OFFICE_TIMING_PORT || '18482', '--run-dir', runDir],
    { stdio: ['ignore', 'pipe', 'inherit'], env: process.env });
  const line = await new Promise((resolve) => {
    let buf = '';
    child.stdout.on('data', (d) => {
      buf += d;
      const m = buf.match(/^(READY|SKIP|FAIL).*$/m);
      if (m) resolve(m[0]);
    });
    child.on('exit', () => resolve(buf.trim().split('\n').pop() || 'FAIL: the instance exited'));
  });
  if (!line.startsWith('READY')) {
    child.kill('SIGTERM');
    console.log(line.startsWith('SKIP') ? line : `FAIL instance: ${line}`);
    process.exit(line.startsWith('SKIP') ? 2 : 1);
  }
  const [, base, credsFile] = line.split(' ');
  return {
    base,
    creds: readCreds(credsFile),
    stop: () => new Promise((resolve) => { child.on('exit', resolve); child.kill('SIGTERM'); setTimeout(resolve, 40000); }),
  };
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

/** Files, signed in. A reload that lands on the app's sign-in page signs in again (the server's session). */
async function openFiles(page, base, user, pw) {
  await page.goto(`${base}/webmail/files`, { waitUntil: 'load' });
  for (let i = 0; i < 2 && page.url().includes('/login'); i++) {
    await finishSignIn(page, user, pw);
    await page.goto(`${base}/webmail/files`, { waitUntil: 'load' });
  }
  if (page.url().includes('/login')) throw new Error(`not signed in: ${page.url()}`);
  // Files settled: the New buttons are there and the address stays the same for 2 s (the app may
  // still redirect once after it loads).
  await page.locator('[data-testid=xs-office-new-docx]').waitFor({ state: 'visible', timeout: 60000 });
  for (let i = 0; i < 20; i++) {
    const [url, origin] = [page.url(), await page.evaluate(() => performance.timeOrigin)];
    await page.waitForTimeout(2000);
    if (page.url() === url && (await page.evaluate(() => performance.timeOrigin)) === origin) return;
  }
  throw new Error(`Files did not settle: ${page.url()}`);
}

/** Network counters of the page (CDP): requests and encoded bytes, read as deltas. */
async function netCounter(cdp) {
  const c = { requests: 0, bytes: 0 };
  cdp.on('Network.requestWillBeSent', () => { c.requests += 1; });
  cdp.on('Network.loadingFinished', (e) => { c.bytes += e.encodedDataLength || 0; });
  return c;
}

const editorEl = (page) => page.locator('[data-testid=xs-office-editor]');

async function waitFor(page, fn, arg, ms, what) {
  try {
    await page.waitForFunction(fn, arg, { timeout: ms, polling: 25 });
  } catch {
    const phase = await editorEl(page).getAttribute('data-phase').catch(() => null);
    const failed = await page.locator('[data-testid=xs-office-failed]').innerText().catch(() => '');
    throw new Error(`${what} not within ${ms} ms (phase ${phase}${failed ? `: ${failed}` : ''})`);
  }
}

/** One create, measured. */
async function createOnce(page, net, ext, mode) {
  const origin = await page.evaluate(() => {
    performance.clearMarks();
    window.__xsClick = undefined;
    document.addEventListener('pointerdown', () => { window.__xsClick ??= performance.now(); }, { capture: true, once: true });
    return performance.timeOrigin;
  });
  const n0 = { ...net };
  const button = page.locator(`[data-testid=xs-office-new-${ext}]`);
  await button.waitFor({ state: 'visible', timeout: 60000 });
  await button.click();
  const limit = 120000;
  await waitFor(page, () => document.querySelector('[data-testid=xs-office-editor]')?.getAttribute('data-phase') === 'ready'
    || document.querySelector('[data-testid=xs-office-editor]')?.getAttribute('data-phase') === 'failed', null, limit, 'editor ready');
  if ((await editorEl(page).getAttribute('data-phase')) === 'failed') {
    throw new Error('create failed: ' + (await page.locator('[data-testid=xs-office-failed]').innerText().catch(() => '?')));
  }
  // The header names the new file.
  const header = page.locator('[data-testid=xs-office-header]');
  const input = header.locator('[data-testid=xs-office-name-input]');
  const shownName = (await input.count()) ? await input.inputValue() : await header.locator('[data-testid=xs-office-name]').innerText();
  if (!/untitled/i.test(shownName || '')) throw new Error(`the header shows "${shownName}"`);
  // A typed character lands: the editor reports unsaved changes.
  const frame = page.locator('iframe[data-testid=xs-office-frame][data-shown="1"]');
  if (ext === 'pptx') {
    const box = await frame.boundingBox();
    await page.mouse.click(box.x + box.width * 0.5, box.y + box.height * 0.38);
  }
  await page.keyboard.type('x');
  if (ext === 'xlsx') await page.keyboard.press('Enter');
  await waitFor(page, () => document.querySelector('[data-testid=xs-office-editor]')?.getAttribute('data-save') === 'dirty', null, 30000, 'typed character');
  const t = await page.evaluate(() => {
    const click = window.__xsClick;
    if (typeof click !== 'number') return { reloaded: true, origin: performance.timeOrigin };
    const at = (n) => { const m = performance.getEntriesByName(`xs-office:${n}`).pop(); return m ? Math.max(0, Math.round(m.startTime - click)) : null; };
    return { origin: performance.timeOrigin, row: at('row'), jmap: at('created'), editor: at('editor-ready'), loaded: at('loaded'), editable: Math.round(performance.now() - click) };
  });
  // The page was loaded again between the click and now (or the click never reached it): no number.
  if (t.reloaded || t.origin !== origin) throw new Error(`the page reloaded during the create (${page.url()})`);
  delete t.origin;
  return { ext, mode, ...t, requests: net.requests - n0.requests, bytes: net.bytes - n0.bytes, ok: t.editable < TARGET[mode] };
}

/** Save and go back to Files, so the warm editor is kept (no unsaved changes in it). */
async function saveAndBack(page) {
  await page.keyboard.press(`${MOD}+s`);
  await waitFor(page, () => ['saved', 'clean'].includes(document.querySelector('[data-testid=xs-office-editor]')?.getAttribute('data-save')), null, 30000, 'saved');
  await page.locator('[data-testid=xs-office-back]').click();
  await page.locator('[data-testid=xs-office-editor]').waitFor({ state: 'detached', timeout: 30000 });
}

(async () => {
  const inst = await instance();
  const gpuArgs = process.platform === 'darwin'
    ? ['--enable-unsafe-webgpu', '--enable-features=Vulkan,WebGPU', '--use-angle=metal', '--ignore-gpu-blocklist']
    : ['--disable-features=WebGPU', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'];
  const browser = await chromium.launch({ headless: !process.argv.includes('--headed'), args: gpuArgs });
  const rows = [];
  const failures = [];
  try {
    for (const ext of ['docx', 'xlsx', 'pptx']) {
      const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
      const page = await ctx.newPage();
      const errors = [];
      page.on('pageerror', (e) => errors.push(e.message));
      try {
        await signIn(page, inst.base, inst.creds.ALICE_EMAIL, inst.creds.ALICE_PASSWORD);
        const cdp = await ctx.newCDPSession(page);
        await cdp.send('Network.enable');
        await cdp.send('Network.emulateNetworkConditions', { offline: false, latency: LATENCY, downloadThroughput: -1, uploadThroughput: -1 });
        const net = await netCounter(cdp);
        await openFiles(page, inst.base, inst.creds.ALICE_EMAIL, inst.creds.ALICE_PASSWORD);
        for (const mode of ['cold', 'warm']) {
          try {
            const r = await createOnce(page, net, ext, mode);
            rows.push(r);
            await page.screenshot({ path: path.join(OUT, `${ext}-${mode}.png`) });
            if (!r.ok) failures.push(`${ext} ${mode}: ${r.editable} ms (target < ${TARGET[mode]} ms)`);
            await saveAndBack(page);
          } catch (e) {
            rows.push({ ext, mode, error: e.message });
            failures.push(`${ext} ${mode}: ${e.message}`);
            await page.screenshot({ path: path.join(OUT, `${ext}-${mode}-failed.png`) }).catch(() => {});
            break;
          }
        }
      } catch (e) {
        failures.push(`${ext}: ${e.message}`);
      }
      if (errors.length) console.log(`${ext}: page errors: ${errors.slice(0, 3).join(' | ')}`);
      await ctx.close();
    }
  } finally {
    await browser.close();
    await inst.stop();
  }

  const ms = (v) => (v === null || v === undefined ? '-' : String(v));
  console.log(`\noffice-timing: click "New -> ${Object.values(LABEL).join('/')}" -> editable, ${LATENCY} ms latency, ${process.platform === 'darwin' ? 'GPU' : 'SwiftShader (no GPU)'}`);
  console.log('kind  mode  row ms  jmap ms  editor ms  loaded ms  editable ms  target   requests  bytes      result');
  for (const r of rows) {
    if (r.error) { console.log(`${r.ext}  ${r.mode.padEnd(4)}  ERROR ${r.error}`); continue; }
    console.log(`${r.ext}  ${r.mode.padEnd(4)}  ${ms(r.row).padStart(6)}  ${ms(r.jmap).padStart(7)}  ${ms(r.editor).padStart(9)}  ${ms(r.loaded).padStart(9)}  ${ms(r.editable).padStart(11)}  <${String(TARGET[r.mode]).padEnd(6)}  ${String(r.requests).padStart(8)}  ${String(r.bytes).padStart(9)}  ${r.ok ? 'PASS' : 'FAIL'}`);
  }
  fs.writeFileSync(path.join(OUT, 'results.json'), JSON.stringify({ latencyMs: LATENCY, targets: TARGET, rows }, null, 2));
  for (const f of failures) console.log(`FAIL ${f}`);
  for (const r of rows.filter((x) => x.ok)) console.log(`PASS ${r.ext} ${r.mode} ${r.editable} ms`);
  console.log(`office-timing: ${rows.filter((r) => r.ok).length} passed, ${failures.length} failed; results in ${OUT}`);
  process.exit(failures.length ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
