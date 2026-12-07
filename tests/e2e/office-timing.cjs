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
//   loaded    the document is shown in the editor and its text box has the focus
//   editable  a character typed right then landed (the editor reported the change: xs-office:dirty)
//   header    the header shows the file ready (named, Save offered): React's commit, after editable
// plus the requests and bytes over the network from the click to editable. Targets: cold < 5 s,
// warm < 2 s (click -> editable). Exit 0 only if every run is under its target; 2 = SKIP.
// The build server has no GPU: the editor draws with SwiftShader (software WebGL2), which is in
// the numbers. Nothing here deletes files; all traffic goes to 127.0.0.1.
// Paper: the docx run's browser is en-US with Settings > Paper size on Auto, so its new Document must
// be US Letter (w:pgSz 12240x15840 twips, from /office/templates/blank-letter.docx, which the bundle
// must serve); then Paper size set to A4 in Settings, the next new Document must be A4 (11906x16838)
// in the same US browser. Checked on the bytes each create uploads.
'use strict';
const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');
const zlib = require('zlib');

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

/** True while a web-storage record of the page has `sealed: null` (a token still being sealed), or the page cannot be read. */
async function sealPending(page) {
  return page.evaluate(() => {
    for (const store of [window.localStorage, window.sessionStorage]) {
      for (let i = 0; i < store.length; i++) {
        const v = store.getItem(store.key(i));
        if (!v || !v.includes('"sealed":null')) continue;
        try {
          if (JSON.parse(v).sealed === null) return true;
        } catch {
          // not JSON: not a token record
        }
      }
    }
    return false;
  }).catch(() => true);
}

/**
 * The app's own sign-in card button, and only it: the server's form has a "Sign in" submit button too (#submit-btn),
 * disabled while it submits. Clicking that one waited 30 s in run 15 (Sheets), while the page went on to the inbox.
 */
const appSignInCard = (page) => page.locator('button:not(#submit-btn)').filter({ hasText: /^\s*sign in\s*$/i });

/**
 * From wherever the page is, through the sign-in steps until the app is open: the app's own
 * sign-in page ("Sign in", to the server), the server's form (#password), its consent (#allow-btn).
 * A server session that is still valid skips the form. Done after 2 s in the app with its session stored (sealed).
 */
async function finishSignIn(page, user, pw) {
  const deadline = Date.now() + 90000;
  let submitted = false;
  let settled = 0; // polls in a row in the app (the app redirects to its sign-in page after it loads)
  let cardClicked = null; // when the app's card was clicked, and the address then; cleared once the card goes
  while (Date.now() < deadline) {
    const url = new URL(page.url());
    // The app's own sign-in card ("Sign in", to the server) can show on any app path, not only /login.
    const signInCard = await appSignInCard(page).first().isVisible().catch(() => false);
    if (!signInCard) cardClicked = null;
    const inApp = url.pathname.startsWith('/webmail') && !url.pathname.includes('oauth') && !url.pathname.includes('/auth/callback') && !url.pathname.includes('/login') && !signInCard;
    if (await page.locator('#password').isVisible().catch(() => false) && !submitted) {
      const u = page.locator('#username');
      if (await u.isVisible() && !(await u.inputValue())) await u.fill(user);
      await page.locator('#password').fill(pw);
      await page.locator('#submit-btn').click();
      submitted = true;
    } else if (await page.locator('#allow-btn').isVisible().catch(() => false)) {
      await page.locator('#allow-btn').click();
    } else if (signInCard) {
      // Clicked once, at most 5 s for the click (the card can go before it lands); a card that is still there,
      // on the same address, 15 s after its click is stuck: fail with that rather than wait out the deadline.
      if (!cardClicked) {
        await appSignInCard(page).first().click({ timeout: 5000 }).catch(() => {});
        cardClicked = { at: Date.now(), url: page.url() };
      } else if (Date.now() - cardClicked.at > 15000 && page.url() === cardClicked.url) {
        throw new Error(`the app's Sign in card is still shown 15 s after it was clicked, with no navigation: ${page.url()}`);
      }
    } else if (inApp) {
      // Signed in only once the app has stored the session: its token record has `sealed: null`
      // while it is still being sealed (web/lib/auth/lite-tokens.ts), and a page load before the
      // seal ends drops the record and shows sign-in (run 14: Sheets landed on /login this way).
      if (await sealPending(page)) settled = 0;
      else if (++settled >= 8) return;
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
  const signInShown = async () => page.url().includes('/login')
    || await appSignInCard(page).first().isVisible().catch(() => false);
  await page.waitForTimeout(1000);
  for (let i = 0; i < 2 && await signInShown(); i++) {
    await finishSignIn(page, user, pw);
    await page.goto(`${base}/webmail/files`, { waitUntil: 'load' });
  }
  if (await signInShown()) throw new Error(`not signed in: ${page.url()}`);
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
  const c = { requests: 0, bytes: 0, log: [] };
  const byId = new Map();
  cdp.on('Network.requestWillBeSent', (e) => {
    c.requests += 1;
    if (c.log.length < 2000) {
      const r = { at: Date.now(), url: e.request.url, method: e.request.method, type: e.type, bytes: null, ms: null, sentTs: e.timestamp, phases: null };
      c.log.push(r);
      byId.set(e.requestId, r);
    }
  });
  // Where a slow request's time went (Chrome's own timing, ms): stalled before it started, connecting,
  // sending the body, waiting for the server's first byte.
  cdp.on('Network.responseReceived', (e) => {
    const r = byId.get(e.requestId);
    const t = e.response.timing;
    if (!r || !t) return;
    const ms = (v) => Math.max(0, Math.round(v));
    r.phases = {
      stalled: ms((t.requestTime - r.sentTs) * 1000),
      connect: t.connectStart >= 0 ? ms(t.connectEnd - t.connectStart) : 0,
      send: ms(t.sendEnd - t.sendStart),
      wait: ms(t.receiveHeadersEnd - t.sendEnd),
      reused: !!e.response.connectionReused,
    };
  });
  cdp.on('Network.loadingFinished', (e) => {
    c.bytes += e.encodedDataLength || 0;
    const r = byId.get(e.requestId);
    if (r) { r.bytes = e.encodedDataLength || 0; r.ms = Date.now() - r.at; }
  });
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
    // The create's own marks; the editor frame's (frame-start, frame-ready: the prewarm) stay.
    for (const n of ['row', 'created', 'editor-ready', 'loaded', 'dirty']) performance.clearMarks(`xs-office:${n}`);
    window.__xsClick = undefined;
    window.__xsTyped = undefined;
    window.__xsSteps = {};
    // When the editor's data-phase really turns "ready" in the page (the app's commit), apart from the test's polling.
    window.__xsPhaseObs?.disconnect();
    window.__xsPhaseObs = new MutationObserver(() => {
      if (window.__xsSteps.phaseReady === undefined && document.querySelector('[data-testid=xs-office-editor]')?.getAttribute('data-phase') === 'ready') {
        window.__xsSteps.phaseReady = performance.now();
      }
    });
    window.__xsPhaseObs.observe(document.body, { subtree: true, attributes: true, attributeFilter: ['data-phase'], childList: true });
    // Main-thread tasks over 50 ms (the editor's same-origin frame shares the thread): what a late keystroke waits for.
    window.__xsLong = [];
    window.__xsLongObs?.disconnect();
    try {
      window.__xsLongObs = new PerformanceObserver((l) => { for (const e of l.getEntries()) window.__xsLong.push([e.startTime, e.duration]); });
      window.__xsLongObs.observe({ type: 'longtask' });
    } catch { /* no longtask timing */ }
    // Long animation frames name the scripts that ran in them (Chrome 123+).
    window.__xsLoaf = [];
    window.__xsLoafObs?.disconnect();
    try {
      window.__xsLoafObs = new PerformanceObserver((l) => {
        for (const e of l.getEntries()) {
          window.__xsLoaf.push({
            start: e.startTime, duration: e.duration, blocking: e.blockingDuration,
            scripts: [...(e.scripts || [])].sort((a, b) => b.duration - a.duration).slice(0, 3)
              .map((x) => `${Math.round(x.duration)}ms ${x.invokerType}:${x.invoker || ''} ${x.sourceFunctionName || ''}@${(x.sourceURL || '').split('/').pop()}:${x.sourceCharPosition ?? ''}`),
          });
        }
      });
      window.__xsLoafObs.observe({ type: 'long-animation-frame' });
      // And the frames before it, from page load (the browser's buffer): what the click itself waited on.
      window.__xsPreLoaf = [];
      new PerformanceObserver((l, o) => {
        for (const e of l.getEntries()) {
          window.__xsPreLoaf.push({
            start: e.startTime, duration: e.duration, blocking: e.blockingDuration,
            scripts: [...(e.scripts || [])].sort((a, b) => b.duration - a.duration).slice(0, 3)
              .map((x) => `${Math.round(x.duration)}ms ${x.invokerType}:${x.invoker || ''} ${x.sourceFunctionName || ''}@${(x.sourceURL || '').split('/').pop()}:${x.sourceCharPosition ?? ''}`),
          });
        }
        o.disconnect();
      }).observe({ type: 'long-animation-frame', buffered: true });
    } catch { /* no LoAF */ }
    document.addEventListener('pointerdown', () => { window.__xsClick ??= performance.now(); }, { capture: true, once: true });
    return performance.timeOrigin;
  });
  const n0 = { ...net };
  const button = page.locator(`[data-testid=xs-office-new-${ext}]`);
  await button.waitFor({ state: 'visible', timeout: 60000 });
  await button.click();
  const limit = 120000;
  // Typed as soon as the document is shown with the focus in it (the app's "loaded" mark), as a person
  // would, not when the header turns ready.
  await waitFor(page, () => performance.getEntriesByName('xs-office:loaded').length > 0
    || document.querySelector('[data-testid=xs-office-editor]')?.getAttribute('data-phase') === 'failed', null, limit, 'document shown');
  const step = (name) => page.evaluate((n) => { window.__xsSteps[n] ??= performance.now(); }, name).catch(() => {});
  await step('testSawLoaded');
  if ((await editorEl(page).getAttribute('data-phase')) === 'failed') {
    throw new Error('create failed: ' + (await page.locator('[data-testid=xs-office-failed]').innerText().catch(() => '?')));
  }
  const frame = page.locator('iframe[data-testid=xs-office-frame][data-shown="1"]');
  if (ext === 'pptx') {
    const box = await frame.boundingBox();
    await page.mouse.click(box.x + box.width * 0.5, box.y + box.height * 0.38);
  }
  await page.evaluate(() => {
    window.__xsTyped = performance.now();
    window.__xsKey = null;
    // When the key reaches the editor's page, and how long it waited in the queue (same clock: the frame's).
    const w = document.querySelector('iframe[data-testid=xs-office-frame][data-shown="1"]')?.contentWindow;
    if (w) {
      w.addEventListener('keydown', (e) => {
        window.__xsKey ??= { handledEpoch: w.performance.timeOrigin + w.performance.now(), queuedMs: Math.round(w.performance.now() - e.timeStamp), target: e.target?.tagName };
      }, { capture: true, once: true });
    }
  });
  await page.keyboard.type('x');
  if (ext === 'xlsx') await page.keyboard.press('Enter');
  // Landed: the editor reported the change (its own event, before React shows it).
  await waitFor(page, () => performance.getEntriesByName('xs-office:dirty').length > 0, null, 30000, 'typed character');
  // Then the header: ready, naming the new file, the change shown as unsaved.
  await waitFor(page, () => {
    const el = document.querySelector('[data-testid=xs-office-editor]');
    return el?.getAttribute('data-phase') === 'ready' && el?.getAttribute('data-save') === 'dirty';
  }, null, 30000, 'header ready');
  const header = page.locator('[data-testid=xs-office-header]');
  const input = header.locator('[data-testid=xs-office-name-input]');
  const shownName = (await input.count()) ? await input.inputValue() : await header.locator('[data-testid=xs-office-name]').innerText();
  if (!/untitled/i.test(shownName || '')) throw new Error(`the header shows "${shownName}"`);
  await step('headerChecked');
  const t = await page.evaluate(() => {
    const click = window.__xsClick;
    if (typeof click !== 'number') return { reloaded: true, origin: performance.timeOrigin };
    const at = (n) => { const m = performance.getEntriesByName(`xs-office:${n}`).pop(); return m ? Math.max(0, Math.round(m.startTime - click)) : null; };
    const now = performance.now();
    const loadedAt = performance.getEntriesByName('xs-office:loaded').pop()?.startTime ?? click;
    // long tasks after the document was shown, until the typed character landed
    const late = window.__xsLong.filter(([t, d]) => t + d > loadedAt && t < now);
    return {
      origin: performance.timeOrigin, row: at('row'), jmap: at('created'), editor: at('editor-ready'), loaded: at('loaded'),
      typed: typeof window.__xsTyped === 'number' ? Math.round(window.__xsTyped - click) : null,
      editable: at('dirty'),
      header: typeof window.__xsSteps.phaseReady === 'number' ? Math.round(Math.max(window.__xsSteps.phaseReady, performance.getEntriesByName('xs-office:dirty').pop()?.startTime ?? 0) - click) : null,
      busy: Math.round(late.reduce((sum, [, d]) => sum + d, 0)), longest: Math.round(Math.max(0, ...late.map(([, d]) => d))),
      steps: Object.fromEntries(Object.entries(window.__xsSteps).map(([k, v]) => [k, Math.round(v - click)])),
      key: window.__xsKey ? { at: Math.round(window.__xsKey.handledEpoch - performance.timeOrigin - click), queuedMs: window.__xsKey.queuedMs, target: window.__xsKey.target } : null,
      frames: window.__xsLoaf.filter((f) => f.start + f.duration > loadedAt && f.start < now)
        .sort((a, b) => b.duration - a.duration).slice(0, 4)
        .map((f) => ({ at: Math.round(f.start - click), ms: Math.round(f.duration), blocking: Math.round(f.blocking), scripts: f.scripts })),
      loadedEpoch: performance.timeOrigin + loadedAt, endEpoch: performance.timeOrigin + now,
      // The prewarm, relative to the click: when the editor frame was added to the page (any time), when it
      // started and was ready (the pool's marks, newer bundles), and the long frames from 4 s before the
      // click until the row showed, which the click's own handling waited behind.
      prewarm: {
        frameAdded: (window.__xsFramesAdded || []).map((t) => Math.round(t - click)),
        frameStart: performance.getEntriesByName('xs-office:frame-start').map((m) => Math.round(m.startTime - click)),
        frameReady: performance.getEntriesByName('xs-office:frame-ready').map((m) => Math.round(m.startTime - click)),
        sizes: (window.__xsFrameSizes || []).map(([t, w, h, f]) => `${Math.round(t - click)}ms #${f} ${w}x${h}`),
        // A frame's size changing after the click (its first size, and 0x0 while attaching, aside): the editor re-lays out.
        resizes: (window.__xsFrameSizes || []).filter(([t, w, h, f], i, all) => {
          if (t < click || (w === 0 && h === 0)) return false;
          const before = all.slice(0, i).filter((x) => x[3] === f && !(x[1] === 0 && x[2] === 0)).pop();
          return !!before && (before[1] !== w || before[2] !== h);
        }).map(([t, w, h, f]) => `${Math.round(t - click)}ms #${f} ${w}x${h}`),
        replaced: performance.getEntriesByName('xs-office:frame-replaced').map((m) => `${Math.round(m.startTime - click)}ms ${JSON.stringify(m.detail)}`),
        slot: (() => { const r = document.querySelector('[data-testid=xs-office-slot]')?.getBoundingClientRect(); return r ? `${Math.round(r.left)},${Math.round(r.top)} ${Math.round(r.width)}x${Math.round(r.height)}` : null; })(),
      },
      preFrames: (window.__xsPreLoaf || [])
        .filter((f) => f.start + f.duration > click - 4000 && f.start < click + (performance.getEntriesByName('xs-office:row').pop()?.startTime ?? now) - click)
        .sort((a, b) => b.duration - a.duration).slice(0, 4)
        .map((f) => ({ at: Math.round(f.start - click), ms: Math.round(f.duration), blocking: Math.round(f.blocking), scripts: f.scripts })),
    };
  });
  // The page was loaded again between the click and now (or the click never reached it): no number.
  if (t.reloaded || t.origin !== origin) throw new Error(`the page reloaded during the create (${page.url()})`);
  delete t.origin;
  // requests sent after the document was shown (what the first keystroke may wait on)
  const clickEpoch = t.loadedEpoch - (t.loaded ?? 0);
  const lateRequests = net.log.filter((r) => r.at > t.loadedEpoch && r.at <= t.endEpoch)
    .map((r) => `+${Math.round(r.at - clickEpoch)}ms ${r.type || ''} ${r.url.replace(/^https?:\/\/[^/]+/, '').slice(0, 100)} ${r.bytes ?? '?'}B ${r.ms ?? '?'}ms`);
  // requests from the click until the file was created (the jmap column): the template and the create
  const createdEpoch = clickEpoch + (t.jmap ?? 0);
  const createRequests = net.log.filter((r) => r.at >= clickEpoch - 50 && r.at <= createdEpoch)
    .map((r) => `+${Math.round(r.at - clickEpoch)}ms ${r.method || ''} ${r.url.replace(/^https?:\/\/[^/]+/, '').slice(0, 80)} ${r.bytes ?? '?'}B ${r.ms ?? '?'}ms`
      + (r.phases ? ` (stalled ${r.phases.stalled}, connect ${r.phases.connect}${r.phases.reused ? ' reused' : ''}, send ${r.phases.send}, server ${r.phases.wait})` : ''));
  delete t.loadedEpoch; delete t.endEpoch;
  return { ext, mode, ...t, createRequests, lateRequests, requests: net.requests - n0.requests, bytes: net.bytes - n0.bytes, ok: typeof t.editable === 'number' && t.editable < TARGET[mode] };
}

/** The gap (px) between the end of the name's text in the header and its extension, as drawn. */
function nameGap(page) {
  return page.evaluate(() => {
    const input = document.querySelector('[data-testid=xs-office-name-input]');
    const ext = document.querySelector('[data-testid=xs-office-name-ext]');
    if (!input || !ext) return null;
    const cs = getComputedStyle(input);
    const ctx = document.createElement('canvas').getContext('2d');
    ctx.font = `${cs.fontStyle} ${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`;
    const r = input.getBoundingClientRect();
    const left = r.left + parseFloat(cs.borderLeftWidth) + parseFloat(cs.paddingLeft);
    const right = r.right - parseFloat(cs.borderRightWidth) - parseFloat(cs.paddingRight);
    const end = Math.min(left + ctx.measureText(input.value).width, right);
    return Math.round((ext.getBoundingClientRect().left - end) * 10) / 10;
  });
}

/** One file out of a zip (central directory; stored or deflated), or null. */
function zipEntry(buf, name) {
  let e = buf.length - 22;
  while (e >= 0 && buf.readUInt32LE(e) !== 0x06054b50) e--;
  if (e < 0) return null;
  let p = buf.readUInt32LE(e + 16);
  for (let i = buf.readUInt16LE(e + 10); i > 0; i--) {
    const method = buf.readUInt16LE(p + 10), size = buf.readUInt32LE(p + 20);
    const nl = buf.readUInt16LE(p + 28), xl = buf.readUInt16LE(p + 30), cl = buf.readUInt16LE(p + 32), off = buf.readUInt32LE(p + 42);
    if (buf.toString('utf8', p + 46, p + 46 + nl) === name) {
      const start = off + 30 + buf.readUInt16LE(off + 26) + buf.readUInt16LE(off + 28);
      const data = buf.subarray(start, start + size);
      return method === 8 ? zlib.inflateRawSync(data) : data;
    }
    p += 46 + nl + xl + cl;
  }
  return null;
}

/** The page size (twips) of a .docx: its body's w:pgSz. */
function docxPageSize(bytes) {
  const xml = zipEntry(bytes, 'word/document.xml')?.toString('utf8') || '';
  const tag = xml.match(/<w:pgSz\b[^>]*>/)?.[0] || '';
  const w = Number(tag.match(/w:w="(\d+)"/)?.[1]), h = Number(tag.match(/w:h="(\d+)"/)?.[1]);
  return tag ? { w, h } : null;
}

/** The files a page uploads inline (JMAP Blob/upload data:asBase64), as Buffers, in order. */
function watchUploads(page) {
  const files = [];
  page.on('request', (req) => {
    const body = req.method() === 'POST' ? req.postData() : null;
    if (!body || !body.includes('Blob/upload')) return;
    try {
      for (const [name, args] of JSON.parse(body).methodCalls || []) {
        if (name !== 'Blob/upload') continue;
        for (const c of Object.values(args.create || {})) {
          for (const d of c.data || []) if (d['data:asBase64']) files.push(Buffer.from(d['data:asBase64'], 'base64'));
        }
      }
    } catch { /* not JSON */ }
  });
  return files;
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
  let paper = null;
  let paperA4 = null;
  let gaps = null;
  /** The name and its extension sit together: short and long names, at rest and while editing (gap 0-4 px). */
  async function checkNameGap(page) {
    const input = page.locator('[data-testid=xs-office-name-input]');
    const out = {};
    out['short, at rest'] = await nameGap(page);
    await input.click();
    out['short, editing'] = await nameGap(page);
    const long = 'Quarterly purchases and supplier invoices for the northern region warehouse';
    await input.fill(long);
    out['long, editing'] = await nameGap(page);
    await input.press('Enter');
    await page.waitForFunction((n) => document.querySelector('[data-testid=xs-office-name-input]')?.value === n
      && document.activeElement !== document.querySelector('[data-testid=xs-office-name-input]'), long, { timeout: 30000 });
    await page.waitForTimeout(300);
    out['long, at rest'] = await nameGap(page);
    const bad = Object.entries(out).filter(([, g]) => g === null || g < -1 || g > 4);
    for (const [k, g] of bad) failures.push(`name gap ${k}: ${g} px (want 0-4)`);
    // Back into the document, so Save (Mod+S) reaches the editor.
    const box = await page.locator('iframe[data-testid=xs-office-frame][data-shown="1"]').boundingBox();
    await page.mouse.click(box.x + box.width * 0.5, box.y + box.height * 0.3);
    return { ok: bad.length === 0, out };
  }
  /** The bundle serves blank-letter.docx, and the Document the en-US user just made is Letter. */
  async function checkLetter(page, base, uploaded) {
    const res = await page.request.get(`${base}/office/templates/blank-letter.docx`).catch(() => null);
    const body = res?.ok() ? await res.body() : Buffer.alloc(0);
    const served = body.length > 200 && body[0] === 0x50 && body[1] === 0x4b;
    const size = uploaded ? docxPageSize(uploaded) : null;
    const ok = served && !!size && size.w === 12240 && size.h === 15840;
    const what = `template ${served ? 'served' : `NOT served (HTTP ${res ? res.status() : 'error'})`}, new Document ${size ? `${size.w}x${size.h}` : uploaded ? 'without w:pgSz' : 'not uploaded inline'}`;
    if (!ok) failures.push(`docx paper (en-US): ${what}, want 12240x15840 (Letter)`);
    return { ok, what };
  }
  /** Settings > Paper size = A4 in the US browser; the next new Document is A4. Not a timing row. */
  async function checkA4(page, net, uploads) {
    await page.goto(`${inst.base}/webmail/settings/language`, { waitUntil: 'load' });
    if (page.url().includes('/login')) await finishSignIn(page, inst.creds.ALICE_EMAIL, inst.creds.ALICE_PASSWORD);
    const select = page.locator('select:has(option[value="letter"]):has(option[value="a4"])');
    await select.waitFor({ state: 'visible', timeout: 60000 });
    await select.selectOption('a4');
    await page.waitForTimeout(3000); // the settings sync sends it
    await openFiles(page, inst.base, inst.creds.ALICE_EMAIL, inst.creds.ALICE_PASSWORD);
    const before = uploads.length;
    await createOnce(page, net, 'docx', 'cold');
    const size = uploads[before] ? docxPageSize(uploads[before]) : null;
    const ok = !!size && size.w === 11906 && size.h === 16838;
    const what = `Paper size A4 in Settings, US browser: new Document ${size ? `${size.w}x${size.h}` : 'not uploaded inline'}`;
    if (!ok) failures.push(`docx paper: ${what}, want 11906x16838 (A4)`);
    await saveAndBack(page);
    // Back to Auto: the setting syncs with the account, and a reused instance keeps the account.
    await page.goto(`${inst.base}/webmail/settings/language`, { waitUntil: 'load' });
    if (page.url().includes('/login')) await finishSignIn(page, inst.creds.ALICE_EMAIL, inst.creds.ALICE_PASSWORD);
    await select.waitFor({ state: 'visible', timeout: 60000 });
    await select.selectOption('auto');
    await page.waitForTimeout(3000);
    return { ok, what };
  }
  try {
    for (const ext of ['docx', 'xlsx', 'pptx']) {
      // docx: a US browser (paper check below); the others keep the default.
      const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, ...(ext === 'docx' ? { locale: 'en-US' } : {}) });
      // When an editor frame joins the page (the prewarm included), from the first load on.
      await ctx.addInitScript(() => {
        window.__xsFramesAdded = [];
        // Every size the editor frame takes (CSS px), with when: a change at show re-lays the document out.
        window.__xsFrameSizes = [];
        const sizes = new ResizeObserver((list) => {
          for (const e of list) window.__xsFrameSizes.push([performance.now(), Math.round(e.contentRect.width), Math.round(e.contentRect.height), e.target.dataset.xsFrame]);
        });
        new MutationObserver((list) => {
          for (const m of list) for (const n of m.addedNodes) {
            if (n.nodeName === 'IFRAME' && n.getAttribute('data-testid') === 'xs-office-frame') {
              window.__xsFramesAdded.push(performance.now());
              sizes.observe(n);
            }
          }
        }).observe(document, { childList: true, subtree: true });
      });
      const page = await ctx.newPage();
      const errors = [];
      page.on('pageerror', (e) => errors.push(e.message));
      const uploads = watchUploads(page);
      try {
        await signIn(page, inst.base, inst.creds.ALICE_EMAIL, inst.creds.ALICE_PASSWORD);
        const cdp = await ctx.newCDPSession(page);
        await cdp.send('Network.enable');
        await cdp.send('Network.emulateNetworkConditions', { offline: false, latency: LATENCY, downloadThroughput: -1, uploadThroughput: -1 });
        const net = await netCounter(cdp);
        await openFiles(page, inst.base, inst.creds.ALICE_EMAIL, inst.creds.ALICE_PASSWORD);
        for (const mode of ['cold', 'warm']) {
          try {
            const before = uploads.length;
            const r = await createOnce(page, net, ext, mode);
            rows.push(r);
            if (ext === 'docx' && mode === 'cold') {
              paper = await checkLetter(page, inst.base, uploads[before]);
              gaps = await checkNameGap(page).catch((e) => { failures.push(`name gap: ${e.message}`); return { ok: false, out: { error: e.message } }; });
            }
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
        if (ext === 'docx') {
          paperA4 = await checkA4(page, net, uploads).catch((e) => {
            failures.push(`docx paper A4: ${e.message}`);
            return { ok: false, what: `A4 check failed: ${e.message}` };
          });
        }
      } catch (e) {
        failures.push(`${ext}: ${e.message}`);
        await page.screenshot({ path: path.join(OUT, `${ext}-setup-failed.png`) }).catch(() => {});
        const headings = await page.locator('h1, h2, [role=dialog] h2, [role=alertdialog]').allInnerTexts().catch(() => []);
        console.log(`${ext}: setup failed at ${page.url()}; headings: ${headings.slice(0, 5).join(' | ').slice(0, 300)}`);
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
  console.log('kind  mode  row ms  jmap ms  editor ms  loaded ms  editable ms  header ms  target   requests  bytes      result');
  for (const r of rows) {
    if (r.error) { console.log(`${r.ext}  ${r.mode.padEnd(4)}  ERROR ${r.error}`); continue; }
    console.log(`${r.ext}  ${r.mode.padEnd(4)}  ${ms(r.row).padStart(6)}  ${ms(r.jmap).padStart(7)}  ${ms(r.editor).padStart(9)}  ${ms(r.loaded).padStart(9)}  ${ms(r.editable).padStart(11)}  ${ms(r.header).padStart(9)}  <${String(TARGET[r.mode]).padEnd(6)}  ${String(r.requests).padStart(8)}  ${String(r.bytes).padStart(9)}  ${r.ok ? 'PASS' : 'FAIL'}`);
  }
  fs.writeFileSync(path.join(OUT, 'results.json'), JSON.stringify({ latencyMs: LATENCY, targets: TARGET, rows, paper, paperA4, gaps }, null, 2));
  console.log('after the document was shown, until the typed character landed:');
  for (const r of rows.filter((x) => !x.error)) {
    console.log(`  ${r.ext} ${r.mode}: loaded mark ${ms(r.loaded)} ms, ${Object.entries(r.steps || {}).map(([k, v]) => `${k} ${v} ms`).join(', ')}`);
    console.log(`  ${r.ext} ${r.mode}: key sent at ${ms(r.typed)} ms, reached the editor at ${r.key ? `${r.key.at} ms (queued ${r.key.queuedMs} ms, on ${r.key.target})` : 'never seen'}, long tasks ${r.busy} ms (longest ${r.longest} ms), ${r.lateRequests.length} requests`);
    if (r.prewarm) console.log(`      prewarm (ms from the click): frame added ${JSON.stringify(r.prewarm.frameAdded)}, started ${JSON.stringify(r.prewarm.frameStart)}, ready ${JSON.stringify(r.prewarm.frameReady)}; frame sizes ${r.prewarm.sizes.join(', ')}; slot ${r.prewarm.slot}; resized after the click: ${r.prewarm.resizes.join(', ') || 'none'}; replaced: ${r.prewarm.replaced.join(', ') || 'none'}`);
    for (const f of r.preFrames || []) console.log(`      frame before the row at ${f.at} ms: ${f.ms} ms (blocking ${f.blocking}) ${f.scripts.join(' | ')}`);
    for (const q of r.createRequests.slice(0, 10)) console.log(`      create ${q}`);
    for (const q of r.lateRequests.slice(0, 15)) console.log(`      request ${q}`);
    for (const f of r.frames || []) console.log(`      long frame at ${f.at} ms: ${f.ms} ms (blocking ${f.blocking}) ${f.scripts.join(' | ')}`);
  }
  if (paper) console.log(`paper (en-US docx): ${paper.what} ${paper.ok ? 'PASS' : 'FAIL'}`);
  if (paperA4) console.log(`paper: ${paperA4.what} ${paperA4.ok ? 'PASS' : 'FAIL'}`);
  if (gaps) console.log(`name gap (px, want 0-4): ${Object.entries(gaps.out).map(([k, g]) => `${k} ${g}`).join(', ')} ${gaps.ok ? 'PASS' : 'FAIL'}`);
  // The warm editor is shown at the size it waited at: no resize between the click and editable, and
  // the warm editor of the cold run is the one shown (not replaced at the click).
  const resized = rows.filter((r) => r.prewarm && (r.prewarm.resizes.length || r.prewarm.replaced.some((x) => Number.parseInt(x, 10) >= 0)));
  console.log(`resize at show: ${resized.length ? resized.map((r) => `${r.ext} ${r.mode} (${[...r.prewarm.resizes, ...r.prewarm.replaced.map((x) => `replaced ${x}`)].join(', ')})`).join('; ') : 'none'} ${resized.length ? 'FAIL' : 'PASS'}`);
  if (resized.length) failures.push(`resize at show: ${resized.map((r) => `${r.ext} ${r.mode}`).join(', ')}`);
  for (const f of failures) console.log(`FAIL ${f}`);
  for (const r of rows.filter((x) => x.ok)) console.log(`PASS ${r.ext} ${r.mode} ${r.editable} ms`);
  console.log(`office-timing: ${rows.filter((r) => r.ok).length} passed, ${failures.length} failed; results in ${OUT}`);
  process.exit(failures.length ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
