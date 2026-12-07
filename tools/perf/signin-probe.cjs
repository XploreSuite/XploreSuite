// Sign-in bounce probe: fresh browser contexts sign in, then load /webmail/files in full, as
// tests/e2e/office-timing.cjs does, and stay 15 s. Contexts run with or without a bounded CPU load
// (PROBE_LOOPS busy loops at normal priority; no CDP throttling), chosen by PROBE_LOAD.
// Per context it logs main-frame navigations with times, history.pushState/replaceState and
// location.assign/replace calls with their stacks, Navigation API navigate events, the Web Lock
// state and the session records' seal state (names and sealed/sealingSince only, never values) at
// every page load and at the end, IndexedDB/WebCrypto/lock timings, a 1 s heartbeat's lateness,
// console messages (long opaque strings redacted), and auth/JMAP response statuses (path only, no
// query). A context that does not end in Files keeps a Playwright trace and a screenshot; a trace
// holds the throwaway instance's credentials, so keep traces on the machine that ran the probe.
// All traffic is local (the instance listens on 127.0.0.1).
// Env: XS_TEST_BIN (server binary), XS_PLAYWRIGHT (Playwright package folder, required),
//   PROBE_DIR (output, default <repo>/build/perf/probe-<UTC stamp>), PROBE_PORT (first of 10, default 18600),
//   PROBE_N (contexts, default 10), PROBE_LOAD (odd | all | none | first-<k>, default odd),
//   PROBE_LOOPS (busy loops in a loaded context, default 4).
// Prints one line per event, an END line per context and a SUMMARY line; writes summary.json to PROBE_DIR.
'use strict';
const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');

if (!process.env.XS_PLAYWRIGHT) { console.log('PROBE FAIL: set XS_PLAYWRIGHT to a Playwright package folder'); process.exit(2); }
const { chromium } = require(process.env.XS_PLAYWRIGHT);
const ROOT = path.resolve(__dirname, '../..');
const OUT = process.env.PROBE_DIR
  || path.join(ROOT, 'build/perf', `probe-${new Date().toISOString().replace(/[-:]/g, '').replace(/\..*/, 'Z')}`);
const N = Number(process.env.PROBE_N || 10);
const LOAD = process.env.PROBE_LOAD || 'odd'; // odd | all | none | first-<k> (contexts 1..k without load, the rest with)
fs.mkdirSync(OUT, { recursive: true });
const redact = (s) => String(s).replace(/[A-Za-z0-9_\-.+/=]{40,}/g, '<redacted>').slice(0, 400);
const log = (...a) => console.log(new Date().toISOString().slice(11, 23), ...a);

function readCreds(file) {
  const c = {};
  for (const l of fs.readFileSync(file, 'utf8').split('\n')) { const m = l.match(/^([A-Z_]+)='?(.*?)'?$/); if (m) c[m[1]] = m[2]; }
  return c;
}

async function instance() {
  // An instance already running: PROBE_BASE (its URL) and PROBE_CREDS (a KEY=value file, read, never printed).
  if (process.env.PROBE_BASE) {
    const c = readCreds(process.env.PROBE_CREDS);
    return { base: process.env.PROBE_BASE, creds: { ALICE_EMAIL: c[process.env.PROBE_USER_KEY || 'ALICE_EMAIL'], ALICE_PASSWORD: c[process.env.PROBE_PASS_KEY || 'ALICE_PASSWORD'] }, stop: async () => {} };
  }
  const child = spawn('python3', ['-I', path.join(ROOT, 'tests/e2e/office-instance.py'), '--port-base', process.env.PROBE_PORT || '18600', '--run-dir', path.join(OUT, 'instance')],
    { stdio: ['ignore', 'pipe', 'inherit'], env: process.env });
  const line = await new Promise((resolve) => {
    let buf = '';
    child.stdout.on('data', (d) => { buf += d; const m = buf.match(/^(READY|SKIP|FAIL).*$/m); if (m) resolve(m[0]); });
    child.on('exit', () => resolve('FAIL: the instance exited'));
  });
  if (!line.startsWith('READY')) { child.kill('SIGTERM'); throw new Error(line); }
  const [, base, credsFile] = line.split(' ');
  return { base, creds: readCreds(credsFile), stop: () => new Promise((r) => { child.on('exit', r); child.kill('SIGTERM'); setTimeout(r, 40000); }) };
}

/** Bounded CPU load: PROBE_LOOPS busy loops (default 4), killed by the caller (and by timeout after 180 s at most). */
function startLoad() {
  const loops = Number(process.env.PROBE_LOOPS || 4);
  return spawn('timeout', ['180', 'bash', '-c', `for i in $(seq 1 ${loops}); do (while :; do :; done) & done; wait`], { stdio: 'ignore', detached: true });
}
function stopLoad(p) { if (p) try { process.kill(-p.pid, 'SIGTERM'); } catch { /* gone */ } }

// In every page: hooks that log who navigates, plus the seal and lock state at load.
const INIT = () => {
  const out = (kind, detail) => console.log(`[probe] ${kind} ${JSON.stringify(detail)}`);
  const stack = () => (new Error().stack || '').split('\n').slice(2, 9).map((s) => s.trim()).join(' <- ');
  for (const name of ['pushState', 'replaceState']) {
    const orig = history[name];
    history[name] = function (st, title, url) { out(name, { url: String(url), stack: stack() }); return orig.apply(this, arguments); };
  }
  for (const name of ['assign', 'replace']) {
    try {
      const orig = Location.prototype[name];
      Location.prototype[name] = function (url) { out(`location.${name}`, { url: String(url), stack: stack() }); return orig.call(this, url); };
    } catch { /* not patchable */ }
  }
  if (window.navigation) {
    navigation.addEventListener('navigate', (e) => out('navigate', { url: e.destination.url, type: e.navigationType, userInitiated: e.userInitiated, stack: stack() }));
  }

  // Storage-step timing (durations and outcomes only): IndexedDB opens/deletes of key databases,
  // their transactions and requests, WebCrypto calls, Web Lock waits, and long tasks.
  const T = () => Math.round(performance.now());
  const keyish = (n) => /key|lite/i.test(String(n));
  const idbOpen = IDBFactory.prototype.open;
  IDBFactory.prototype.open = function (name, version) {
    const req = idbOpen.apply(this, arguments);
    if (keyish(name)) {
      const t0 = T();
      out('idb.open', { name, at: t0 });
      for (const ev of ['success', 'error', 'blocked', 'upgradeneeded']) req.addEventListener(ev, () => out(`idb.open.${ev}`, { name, ms: T() - t0 }));
    }
    return req;
  };
  const idbDel = IDBFactory.prototype.deleteDatabase;
  IDBFactory.prototype.deleteDatabase = function (name) {
    const req = idbDel.apply(this, arguments);
    if (keyish(name)) { const t0 = T(); out('idb.delete', { name, at: t0 }); for (const ev of ['success', 'error', 'blocked']) req.addEventListener(ev, () => out(`idb.delete.${ev}`, { name, ms: T() - t0 })); }
    return req;
  };
  if (IDBFactory.prototype.databases) {
    const dbs = IDBFactory.prototype.databases;
    IDBFactory.prototype.databases = function () { const t0 = T(); return dbs.apply(this, arguments).then((r) => { out('idb.databases', { ms: T() - t0, n: r.length }); return r; }); };
  }
  const tx = IDBDatabase.prototype.transaction;
  IDBDatabase.prototype.transaction = function (stores, mode) {
    const t = tx.apply(this, arguments);
    if (keyish(this.name)) {
      const t0 = T(); const db = this.name;
      for (const ev of ['complete', 'abort', 'error']) t.addEventListener(ev, () => out(`idb.tx.${ev}`, { db, stores: String(stores), mode: mode || 'readonly', ms: T() - t0 }));
    }
    return t;
  };
  for (const op of ['get', 'put']) {
    const orig = IDBObjectStore.prototype[op];
    IDBObjectStore.prototype[op] = function () {
      const r = orig.apply(this, arguments);
      if (keyish(this.transaction.db.name)) { const t0 = T(); const db = this.transaction.db.name; for (const ev of ['success', 'error']) r.addEventListener(ev, () => out(`idb.${op}.${ev}`, { db, ms: T() - t0 })); }
      return r;
    };
  }
  for (const op of ['generateKey', 'encrypt', 'decrypt']) {
    const orig = SubtleCrypto.prototype[op];
    SubtleCrypto.prototype[op] = function () {
      const t0 = T();
      return orig.apply(this, arguments).then((v) => { out(`crypto.${op}`, { ms: T() - t0, ok: true }); return v; }, (e) => { out(`crypto.${op}`, { ms: T() - t0, ok: false, err: e && e.name }); throw e; });
    };
  }
  if (navigator.locks) {
    const req = navigator.locks.request.bind(navigator.locks);
    navigator.locks.request = function (name, a, b) {
      const cb = typeof a === 'function' ? a : b; const opts = typeof a === 'function' ? {} : a;
      // Untraced locks pass through with the caller's own arity: (name, cb) must not become (name, cb, undefined).
      if (!/idb-rename|token/.test(name)) return b === undefined ? req(name, a) : req(name, a, b);
      const t0 = T();
      const wrapped = (lock) => { const t1 = T(); out('lock.granted', { name: name.replace(/:[0-9a-f-]{16,}$/, ':<id>'), waitMs: t1 - t0, got: !!lock }); return Promise.resolve(cb(lock)).finally(() => out('lock.released', { name: name.replace(/:[0-9a-f-]{16,}$/, ':<id>'), heldMs: T() - t1 })); };
      return req(name, opts, wrapped);
    };
  }
  try {
    new PerformanceObserver((list) => { for (const e of list.getEntries()) if (e.duration >= 200) out('longtask', { at: Math.round(e.startTime), ms: Math.round(e.duration) }); }).observe({ type: 'longtask', buffered: true });
  } catch { /* none */ }
  const st = setTimeout;
  // Timer lateness: a 1 s heartbeat; how late it fires shows main-thread starvation.
  let beat = T(); const tick = () => { const now = T(); if (now - beat > 1500) out('timer.late', { at: now, lateMs: now - beat - 1000 }); beat = now; st(tick, 1000); }; st(tick, 1000);
  const seal = () => {
    const recs = [];
    for (const [kind, store] of [['local', localStorage], ['session', sessionStorage]]) {
      for (let i = 0; i < store.length; i++) {
        const k = store.key(i); const v = store.getItem(k);
        if (!v || !v.includes('"sealed"')) continue;
        try { const j = JSON.parse(v); recs.push({ kind, key: k, sealed: j.sealed === null ? null : 'set', sealingSince: j.sealingSince ?? null }); } catch { /* not JSON */ }
      }
    }
    return recs;
  };
  window.__probeSeal = seal;
  const atLoad = async (when) => {
    let locks = null;
    try { const q = await navigator.locks.query(); locks = { held: q.held.map((l) => l.name), pending: q.pending.map((l) => l.name) }; } catch { locks = 'n/a'; }
    out(`state@${when}`, { path: location.pathname, seal: seal(), locks });
  };
  atLoad('init');
  document.addEventListener('DOMContentLoaded', () => atLoad('domcontentloaded'));
};

async function sealPending(page) {
  return page.evaluate(() => (window.__probeSeal ? window.__probeSeal() : []).some((r) => r.sealed === null)).catch(() => true);
}

/**
 * The app's own sign-in card button, and only it: the server's form has a "Sign in" submit button too (#submit-btn),
 * disabled while it submits.
 */
const appSignInCard = (page) => page.locator('button:not(#submit-btn)').filter({ hasText: /^\s*sign in\s*$/i });

/** tests/e2e/office-timing.cjs's sign-in: through the steps until 2 s in the app with the session sealed. */
async function finishSignIn(page, user, pw) {
  const deadline = Date.now() + 90000;
  let submitted = false; let settled = 0; let cardClicked = null;
  while (Date.now() < deadline) {
    const url = new URL(page.url());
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
      if (!cardClicked) {
        await appSignInCard(page).first().click({ timeout: 5000 }).catch(() => {});
        cardClicked = { at: Date.now(), url: page.url() };
      } else if (Date.now() - cardClicked.at > 15000 && page.url() === cardClicked.url) {
        throw new Error(`the app's Sign in card is still shown 15 s after it was clicked, with no navigation: ${page.url()}`);
      }
    } else if (inApp) {
      if (await sealPending(page)) settled = 0; else if (++settled >= 8) return;
      await page.waitForTimeout(250);
      continue;
    }
    settled = 0;
    await page.waitForTimeout(250);
  }
  throw new Error(`sign-in did not finish: ${page.url()}`);
}

(async () => {
  const inst = await instance();
  const browser = await chromium.launch({ headless: true, args: ['--disable-features=WebGPU', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const summary = [];
  for (let i = 1; i <= N; i++) {
    const loaded = LOAD === 'all' ? true : LOAD === 'none' ? false : LOAD.startsWith('first-') ? i > Number(LOAD.slice(6)) : i % 2 === 1;
    const load = loaded ? startLoad() : null;
    const t0 = Date.now();
    const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    await ctx.tracing.start({ screenshots: true, snapshots: true });
    await ctx.addInitScript(INIT);
    const page = await ctx.newPage();
    const ms = () => Date.now() - t0;
    page.on('console', (m) => { const t = m.text(); if (t.startsWith('[probe]') || t.startsWith('[auth]') || m.type() === 'error' || m.type() === 'warning') log(`#${i} +${ms()} console.${m.type()}`, redact(t)); });
    page.on('framenavigated', (f) => { if (f === page.mainFrame()) log(`#${i} +${ms()} frame →`, redact(f.url().split('?')[0])); });
    page.on('response', (r) => {
      const u = new URL(r.url());
      if (/jmap|oauth|token|auth|\.well-known|session/i.test(u.pathname)) log(`#${i} +${ms()} ${r.request().method()} ${u.pathname} ${r.status()}`);
    });
    let outcome = 'files';
    try {
      log(`#${i} start (${loaded ? 'with CPU load' : 'no load'}); load1 ${fs.readFileSync('/proc/loadavg', 'utf8').split(' ')[0]}`);
      await page.goto(`${inst.base}/webmail/`, { waitUntil: 'load' });
      await finishSignIn(page, inst.creds.ALICE_EMAIL, inst.creds.ALICE_PASSWORD);
      log(`#${i} +${ms()} signed in at ${page.url().split('?')[0]}; seal ${JSON.stringify(await page.evaluate(() => window.__probeSeal()))}`);
      const cdp = await ctx.newCDPSession(page);
      await cdp.send('Network.enable');
      await cdp.send('Network.emulateNetworkConditions', { offline: false, latency: 170, downloadThroughput: -1, uploadThroughput: -1 });
      await page.goto(`${inst.base}/webmail/files`, { waitUntil: 'load' });
      const deadline = Date.now() + 30000;
      for (;;) {
        if (await page.locator('[data-testid=xs-office-new-docx]').isVisible().catch(() => false)) break;
        if (page.url().includes('/login') || await appSignInCard(page).first().isVisible().catch(() => false)) { outcome = 'SIGN-IN'; break; }
        if (Date.now() > deadline) { outcome = 'timeout'; break; }
        await page.waitForTimeout(250);
      }
      if (outcome === 'files') {
        // The bounce can come after Files has rendered: stay 15 s, hooks on.
        log(`#${i} +${ms()} Files shown; staying 15 s`);
        const stay = Date.now() + 15000;
        while (Date.now() < stay) {
          if (page.url().includes('/login') || await appSignInCard(page).first().isVisible().catch(() => false)) { outcome = 'SIGN-IN after Files'; break; }
          await page.waitForTimeout(250);
        }
      }
      if (outcome.startsWith('SIGN-IN')) await page.waitForTimeout(3000); // the rest of the bounce
    } catch (e) { outcome = `error: ${redact(e.message)}`; }
    const endState = await page.evaluate(async () => {
      let locks = null;
      try { const q = await navigator.locks.query(); locks = { held: q.held.map((l) => l.name), pending: q.pending.map((l) => l.name) }; } catch { locks = 'n/a'; }
      return { path: location.pathname, seal: window.__probeSeal ? window.__probeSeal() : null, locks };
    }).catch((e) => ({ error: e.message }));
    log(`#${i} +${ms()} END ${outcome} load1 ${fs.readFileSync('/proc/loadavg', 'utf8').split(' ')[0]} ${JSON.stringify(endState)}`);
    if (outcome !== 'files') { // any bounce, timeout or error keeps its trace
      await ctx.tracing.stop({ path: path.join(OUT, `trace-${i}.zip`) });
      await page.screenshot({ path: path.join(OUT, `end-${i}.png`) }).catch(() => {});
    } else await ctx.tracing.stop();
    stopLoad(load);
    summary.push({ i, loaded, outcome });
    await ctx.close();
  }
  await browser.close();
  await inst.stop();
  fs.writeFileSync(path.join(OUT, 'summary.json'), JSON.stringify(summary, null, 1));
  log('SUMMARY', summary.map((s) => `#${s.i}${s.loaded ? 'L' : ''}:${s.outcome}`).join(' '));
})().catch((e) => { console.log('PROBE FAIL', redact(e.stack || e)); process.exit(1); });
