// SPDX-License-Identifier: AGPL-3.0-only
// Browser end-to-end test of office documents inside XploreSuite Files, against the running dev
// stack instance A (http://localhost:8080, 127.0.0.1 only; provisioned by scripts/provision-dev.py).
//
//   /opt/homebrew/bin/node tests/e2e/office-browser.cjs [--headed]
//
// 1. anita: Files -> Documents -> the sample .docx opens in the editor in the same page; text typed
//    and saved (the editor's Save) is in the file on the server (JMAP), and survives a reload.
// 2. anita: New Spreadsheet in Files -> a value typed and saved -> the .xlsx is in Files, with it.
// 3. conflict: the .docx changed on the server behind the editor -> Save shows the conflict
//    dialog -> "Save as copy" makes "<name> (copy).docx" with the editor's text.
// 4. read-only share: anita shares the .docx read-only with rahul -> rahul opens it read-only.
// WebGPU: headless Chromium with --enable-unsafe-webgpu (Metal via ANGLE on macOS).
// Screens and saved files go to build/e2e-office/<timestamp>/. Reads run/credentials.env
// without printing it. Exit 0 only if every step passed.
'use strict';
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

const ROOT = path.resolve(__dirname, '../..');
const PW = [path.join(ROOT, 'build/bulwark-brand-src/node_modules/playwright'), path.join(ROOT, 'build/bulwark-lite-src3/node_modules/playwright')]
  .find((p) => fs.existsSync(p));
if (!PW) { console.error('SKIP: no Playwright (build the web app first: tools/build-web.sh)'); process.exit(2); }
const { chromium } = require(PW);
const BASE = `http://localhost:${process.env.XS_DEV_HTTP_PORT || 8080}`;
const OUT = path.join(ROOT, 'build/e2e-office', new Date().toISOString().replace(/[-:]/g, '').replace(/\..*/, 'Z'));
fs.mkdirSync(OUT, { recursive: true });
const HEADED = process.argv.includes('--headed');
const C = {};
for (const l of fs.readFileSync(path.join(ROOT, 'run/credentials.env'), 'utf8').split('\n')) {
  const m = l.match(/^([A-Z_]+)='?(.*?)'?$/); if (m) C[m[1]] = m[2];
}
const MOD = process.platform === 'darwin' ? 'Meta' : 'Control';
const results = [];
function pass(name, detail) { results.push({ name, ok: true, detail }); console.log(`PASS ${name}${detail ? ' - ' + detail : ''}`); }
function fail(name, detail) { results.push({ name, ok: false, detail }); console.log(`FAIL ${name} - ${detail}`); }

// ---- JMAP (Basic auth, loopback) ----
const USING = ['urn:ietf:params:jmap:core', 'urn:ietf:params:jmap:filenode'];
function basic(user, pw) { return 'Basic ' + Buffer.from(`${user}:${pw}`).toString('base64'); }
async function session(auth) { const r = await fetch(`${BASE}/jmap/session`, { headers: { Authorization: auth } }); if (!r.ok) throw new Error(`session ${r.status}`); return r.json(); }
async function jmap(auth, calls) {
  const r = await fetch(`${BASE}/jmap/`, { method: 'POST', headers: { Authorization: auth, 'Content-Type': 'application/json' }, body: JSON.stringify({ using: USING, methodCalls: calls }) });
  if (!r.ok) throw new Error(`jmap ${r.status}`);
  return (await r.json()).methodResponses;
}
async function nodes(auth, acc) { return (await jmap(auth, [['FileNode/get', { accountId: acc, ids: null, properties: ['id', 'name', 'blobId', 'parentId', 'size'] }, 'g']]))[0][1].list; }
async function download(auth, acc, blobId) {
  const r = await fetch(`${BASE}/jmap/download/${acc}/${blobId}/f?accept=application/octet-stream`, { headers: { Authorization: auth } });
  if (!r.ok) throw new Error(`download ${r.status}`);
  return Buffer.from(await r.arrayBuffer());
}
async function upload(auth, acc, bytes, type) {
  const r = await fetch(`${BASE}/jmap/upload/${acc}/`, { method: 'POST', headers: { Authorization: auth, 'Content-Type': type }, body: bytes });
  if (!r.ok) throw new Error(`upload ${r.status}`);
  return (await r.json()).blobId;
}
/** Text of the zip parts whose names match `re` (python's zipfile; no zip library here). */
function zipText(buf, re, label) {
  const file = path.join(OUT, label);
  fs.writeFileSync(file, buf);
  return execFileSync('python3', ['-I', '-c',
    'import sys,zipfile,re\nz=zipfile.ZipFile(sys.argv[1])\nprint("\\n".join(z.read(n).decode("utf-8","replace") for n in z.namelist() if re.search(sys.argv[2],n)))',
    file, re], { encoding: 'utf8', maxBuffer: 64 << 20 });
}

// ---- browser helpers ----
async function signIn(page, user, pw) {
  // The sign-in page hides its form while it looks up the OAuth client (/api/auth/client), then
  // shows it again. Wait for the lookup's answer and the form shown after it: an isVisible() check
  // in the hidden window skipped the username, and the click then sent an empty one.
  const clientLookup = page.waitForResponse((r) => new URL(r.url()).pathname === '/api/auth/client', { timeout: 60000 });
  clientLookup.catch(() => {}); // awaited below; no unhandled rejection if goto fails first
  await page.goto(`${BASE}/webmail/`, { waitUntil: 'load' });
  await clientLookup;
  await page.waitForFunction(() => {
    const f = document.getElementById('login-form');
    return !!f && !f.hidden && f.offsetParent !== null;
  }, null, { timeout: 30000, polling: 250 });
  const u = page.locator('#username');
  if (!(await u.inputValue())) await u.fill(user);
  await page.locator('#password').fill(pw);
  await page.locator('#submit-btn').click();
  try { await page.waitForSelector('#allow-btn', { timeout: 4000 }); await page.locator('#allow-btn').click(); } catch { /* no consent */ }
  await waitSignedIn(page);
}
/**
 * Signed in: the address has left the sign-in steps (the server's form, the OAuth callback
 * /webmail/<locale>/auth/callback/ that is still exchanging the code, the app's /login), no
 * "Sign in" button shows, and the mail view's folder list is there (components/layout/sidebar.tsx,
 * data-testid=folder-row: rendered only once the session has loaded the mailboxes).
 */
async function waitSignedIn(page, ms = 90000) {
  const signingIn = (p) => !p.startsWith('/webmail') || /oauth|\/auth\/callback\/?$|\/login\/?$/.test(p);
  const t0 = Date.now();
  for (;;) {
    const p = new URL(page.url()).pathname;
    const card = await page.getByRole('button', { name: /^sign in$/i }).isVisible().catch(() => false);
    const folders = await page.locator('[data-testid=folder-row]').first().isVisible().catch(() => false);
    if (!signingIn(p) && !card && folders) return;
    if (Date.now() - t0 > ms) {
      throw new Error(`sign-in did not reach the mail view in ${ms / 1000}s: at ${page.url()}`
        + (signingIn(p) ? ' (still a sign-in step)' : card ? ' (the app shows its Sign in page)' : ' (no mail folder list)'));
    }
    await page.waitForTimeout(250);
  }
}
const editor = (page) => page.locator('[data-testid=xs-office-editor]');
async function waitPhase(page, want = 'ready', ms = 120000) {
  const t0 = Date.now();
  for (;;) {
    const e = editor(page);
    const ph = (await e.count()) ? await e.getAttribute('data-phase') : null;
    if (ph === want) return true;
    if (ph === 'failed') throw new Error('editor failed: ' + (await page.locator('[data-testid=xs-office-failed]').innerText().catch(() => '?')));
    if (Date.now() - t0 > ms) throw new Error(`editor phase ${ph}, wanted ${want}`);
    await page.waitForTimeout(500);
  }
}
async function waitSave(page, want, ms = 60000) {
  const t0 = Date.now();
  for (;;) {
    const s = await editor(page).getAttribute('data-save');
    if (want.includes(s)) return s;
    if (Date.now() - t0 > ms) throw new Error(`save state ${s}, wanted ${want.join('/')}`);
    await page.waitForTimeout(300);
  }
}
/** Put the caret in the document area of the editor and type there. */
async function typeIntoEditor(page, text, { home = true } = {}) {
  const frame = page.locator('[data-testid=xs-office-frame]');
  const box = await frame.boundingBox();
  await page.mouse.click(box.x + box.width * 0.5, box.y + box.height * 0.55);
  await page.waitForTimeout(400);
  if (home) { await page.keyboard.press(`${MOD}+ArrowUp`); await page.keyboard.press('Control+Home'); }
  await page.keyboard.type(text, { delay: 30 });
  await page.waitForTimeout(500);
}
async function shot(page, name) { await page.screenshot({ path: path.join(OUT, name + '.png') }); }

(async () => {
  const an = basic(C.ANITA_EMAIL, C.ANITA_PASSWORD);
  const ra = basic(C.RAHUL_EMAIL, C.RAHUL_PASSWORD);
  let anAcc, raAcc;
  try {
    anAcc = (await session(an)).primaryAccounts['urn:ietf:params:jmap:filenode'] ?? (await session(an)).primaryAccounts['urn:ietf:params:jmap:mail'];
    raAcc = (await session(ra)).primaryAccounts['urn:ietf:params:jmap:mail'];
  } catch (e) { console.error('SKIP: instance A not reachable on localhost:8080 (' + e.message + ')'); process.exit(2); }
  const all0 = await nodes(an, anAcc);
  const docx = all0.find((n) => n.name === 'Elementary school template.docx');
  const docsDir = all0.find((n) => n.name === 'Documents' && !n.blobId);
  if (!docx || !docsDir) { console.error('SKIP: sample files missing (python3 -I scripts/provision-dev.py --fresh)'); process.exit(2); }
  const originalBlob = docx.blobId;
  const originalBytes = await download(an, anAcc, originalBlob);

  // macOS: WebGPU on Metal. Linux build server (no GPU): headless SwiftShader WebGPU initialises
  // but draws nothing, so WebGPU is off there and the editor takes its own WebGL2 fallback
  // (SwiftShader), the path of a browser without WebGPU.
  const gpuArgs = process.platform === 'darwin'
    ? ['--enable-unsafe-webgpu', '--enable-features=Vulkan,WebGPU', '--use-angle=metal', '--ignore-gpu-blocklist']
    : ['--disable-features=WebGPU', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'];
  const browser = await chromium.launch({ headless: !HEADED, args: gpuArgs });
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  const stamp = Date.now().toString(36).toUpperCase();

  // 1. open the sample docx from Files, edit, save, reload
  const marker1 = `XSE2E${stamp}A`;
  try {
    await signIn(page, C.ANITA_EMAIL, C.ANITA_PASSWORD);
    await page.goto(`${BASE}/webmail/files`, { waitUntil: 'load' });
    await page.getByText('Documents', { exact: true }).last().dblclick({ timeout: 30000 });
    await page.getByText('Elementary school template.docx').first().dblclick({ timeout: 30000 });
    await waitPhase(page);
    const title = await page.title();
    if (!/Elementary school template\.docx · .* · XploreSuite/.test(title)) throw new Error('tab title ' + title);
    if (!new URL(page.url()).searchParams.get('edit')) throw new Error('no ?edit= in ' + page.url());
    await page.waitForTimeout(3000);
    await shot(page, '1-docx-open');
    await typeIntoEditor(page, marker1);
    await waitSave(page, ['dirty']);
    await page.keyboard.press(`${MOD}+s`);
    await waitSave(page, ['saved']);
    await shot(page, '1-docx-saved');
    const now = (await nodes(an, anAcc)).find((n) => n.id === docx.id);
    const xml = zipText(await download(an, anAcc, now.blobId), '^word/document\\.xml$', 'saved-1.docx');
    if (!xml.includes(marker1)) throw new Error('marker not in the saved word/document.xml');
    await page.reload({ waitUntil: 'load' });
    await waitPhase(page);
    await page.waitForTimeout(3000);
    await shot(page, '1-docx-reloaded');
    pass('docx open, edit, save, persisted, reopens after reload', `blob ${originalBlob.slice(0, 8)}… -> ${now.blobId.slice(0, 8)}…; title "${title}"`);
  } catch (e) { fail('docx open/edit/save/reload', e.message); await shot(page, '1-failed').catch(() => {}); }

  // 2. new spreadsheet from the Files New bar
  try {
    await page.goto(`${BASE}/webmail/files`, { waitUntil: 'load' });
    await page.getByText('Documents', { exact: true }).last().dblclick({ timeout: 30000 });
    await page.waitForTimeout(1500);
    await page.locator('[data-testid=xs-office-new-xlsx]').click();
    await waitPhase(page);
    await page.waitForTimeout(3000);
    const made = (await nodes(an, anAcc)).filter((n) => /^Untitled spreadsheet.*\.xlsx$/.test(n.name) && n.parentId === docsDir.id);
    if (!made.length) throw new Error('no Untitled spreadsheet.xlsx in Documents after New');
    const value = String(4000 + (Date.now() % 1000));
    const frame = page.locator('[data-testid=xs-office-frame]');
    const box = await frame.boundingBox();
    await page.mouse.click(box.x + 140, box.y + box.height * 0.35);
    await page.keyboard.press(`${MOD}+ArrowUp`);
    await page.keyboard.press(`${MOD}+ArrowLeft`);
    await page.keyboard.type(value, { delay: 30 });
    await page.keyboard.press('Enter');
    await waitSave(page, ['dirty']);
    await page.keyboard.press(`${MOD}+s`);
    await waitSave(page, ['saved']);
    await shot(page, '2-xlsx-saved');
    const node = (await nodes(an, anAcc)).find((n) => n.id === made[made.length - 1].id) ?? made[0];
    const sheet = zipText(await download(an, anAcc, node.blobId), '^xl/(worksheets/sheet1|sharedStrings)\\.xml$', 'saved-2.xlsx');
    if (!sheet.includes(value)) throw new Error(`value ${value} not in the saved sheet`);
    const styles = zipText(await download(an, anAcc, node.blobId), '^xl/styles\\.xml$', 'saved-2b.xlsx');
    const font = (/<font>.*?<name val="([^"]+)"/.exec(styles) || [])[1];
    await page.locator('[data-testid=xs-office-back]').click();
    await page.waitForTimeout(2000);
    if (!(await page.getByText(node.name).count())) throw new Error(`${node.name} not listed in Files after closing`);
    await shot(page, '2-files-listing');
    pass('new spreadsheet: created in the folder, value saved, listed in Files', `${node.name}, default font "${font}"`);
    if (/ゴシック|Gothic|明朝/.test(font || '')) fail('new sheet default font', `Japanese default font "${font}"`);
  } catch (e) { fail('new spreadsheet', e.message); await shot(page, '2-failed').catch(() => {}); }

  // 3. conflict: the file changes on the server while it is open
  const marker3 = `XSE2E${stamp}C`;
  try {
    await page.goto(`${BASE}/webmail/files?edit=${encodeURIComponent(docx.id)}`, { waitUntil: 'load' });
    await waitPhase(page);
    await page.waitForTimeout(3000);
    await typeIntoEditor(page, marker3);
    await waitSave(page, ['dirty']);
    const other = await upload(an, anAcc, originalBytes, 'application/vnd.openxmlformats-officedocument.wordprocessingml.document');
    const set = await jmap(an, [['FileNode/set', { accountId: anAcc, update: { [docx.id]: { blobId: other, modified: null } } }, 's']]);
    if (!set[0][1].updated || !(docx.id in set[0][1].updated)) {
      // the same bytes as now: change them so the versions differ
      throw new Error('could not change the file behind the editor: ' + JSON.stringify(set[0][1]).slice(0, 200));
    }
    // the server names the stored blob differently from the upload: compare what it reports
    const changed = (await nodes(an, anAcc)).find((n) => n.id === docx.id);
    await page.keyboard.press(`${MOD}+s`);
    await page.locator('[data-testid=xs-office-conflict-copy]').waitFor({ state: 'visible', timeout: 30000 });
    await shot(page, '3-conflict-dialog');
    const serverNow = (await nodes(an, anAcc)).find((n) => n.id === docx.id);
    if (serverNow.blobId !== changed.blobId) throw new Error('the editor overwrote the newer version');
    await page.locator('[data-testid=xs-office-conflict-copy]').click();
    await waitSave(page, ['saved']);
    const copy = (await nodes(an, anAcc)).find((n) => /^Elementary school template \(copy\).*\.docx$/.test(n.name));
    if (!copy) throw new Error('no "(copy)" file');
    const xml = zipText(await download(an, anAcc, copy.blobId), '^word/document\\.xml$', 'saved-3.docx');
    if (!xml.includes(marker3)) throw new Error('the copy lacks the editor text');
    await shot(page, '3-saved-as-copy');
    pass('conflict: dialog, no overwrite, saved as copy', copy.name);
  } catch (e) { fail('conflict path', e.message); await shot(page, '3-failed').catch(() => {}); }

  // 4. read-only share
  const rctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const rpage = await rctx.newPage();
  try {
    // Stalwart shares folders (FileNode shareWith is defined for directories): a read-only folder
    // with a copy of the sample document in it.
    // Upload the original bytes here: after check 1's save no file links originalBlob, so it is
    // only reachable again if something re-uploads it, and this check must not lean on check 3.
    const folderName = `Read-only for Rahul ${stamp}`;
    const shareBlob = await upload(an, anAcc, originalBytes, 'application/vnd.openxmlformats-officedocument.wordprocessingml.document');
    const made = await jmap(an, [['FileNode/set', { accountId: anAcc, create: {
      d: { '@type': 'Directory', name: folderName, parentId: null,
           shareWith: { [raAcc]: { mayRead: true, mayAddChildren: false, mayRename: false, mayDelete: false, mayModifyContent: false, mayShare: false } } },
      f: { '@type': 'File', name: 'Shared report.docx', parentId: '#d', blobId: shareBlob,
           mediaType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' } } }, 'sh']]);
    const fileId = made[0][1].created?.f?.id;
    if (!fileId) throw new Error('share setup refused: ' + JSON.stringify(made[0][1].notCreated ?? made[0][1]).slice(0, 400));
    await signIn(rpage, C.RAHUL_EMAIL, C.RAHUL_PASSWORD);
    await rpage.goto(`${BASE}/webmail/files?edit=${encodeURIComponent(`${anAcc}:${fileId}`)}`, { waitUntil: 'load' });
    await waitPhase(rpage);
    await rpage.waitForTimeout(3000);
    await shot(rpage, '4-readonly');
    if ((await editor(rpage).getAttribute('data-readonly')) !== '1') throw new Error('not opened read-only');
    if (!(await rpage.locator('[data-testid=xs-office-readonly]').isVisible())) throw new Error('no read-only badge');
    pass('read-only share opens read-only');
  } catch (e) { fail('read-only share', e.message); await shot(rpage, '4-failed').catch(() => {}); }

  if (errors.length) console.log('page errors:', errors.slice(0, 5).join(' | '));
  await browser.close();

  // Put anita's Files back as provisioned: the sample document's original contents, and the
  // nodes this run made (new spreadsheets, copies, the shared folder) removed on the server.
  // Every step is checked: a sample left changed makes the next run start from wrong data, so a
  // clean-up that did not take fails the run even when every check passed.
  let cleanupOk = false;
  try {
    const problems = [];
    const before = new Set(all0.map((n) => n.id));
    const now0 = await nodes(an, anAcc);
    const made = now0.filter((n) => !before.has(n.id));
    const folders = made.filter((n) => !n.blobId).map((n) => n.id);
    const files = made.filter((n) => n.blobId && !folders.includes(n.parentId)).map((n) => n.id);
    const calls = [];
    // originalBlob is unreachable once no file links it: upload the original bytes and link that
    // id (as check 3 does). Skip it when the sample already holds the original.
    if (now0.find((n) => n.id === docx.id)?.blobId !== originalBlob) {
      const restore = await upload(an, anAcc, originalBytes, 'application/vnd.openxmlformats-officedocument.wordprocessingml.document');
      calls.push(['FileNode/set', { accountId: anAcc, update: { [docx.id]: { blobId: restore, modified: null } } }, 'r']);
    }
    if (files.length) calls.push(['FileNode/set', { accountId: anAcc, destroy: files }, 'df']);
    if (folders.length) calls.push(['FileNode/set', { accountId: anAcc, destroy: folders, onDestroyRemoveChildren: true }, 'dd']);
    const res = calls.length ? await jmap(an, calls) : [];
    for (const [name, body, tag] of res) {
      if (name === 'error') problems.push(`${tag}: ${JSON.stringify(body).slice(0, 200)}`);
      if (body.notUpdated && Object.keys(body.notUpdated).length) problems.push(`sample not updated: ${JSON.stringify(body.notUpdated).slice(0, 200)}`);
      if (body.notDestroyed && Object.keys(body.notDestroyed).length) problems.push(`not destroyed: ${JSON.stringify(body.notDestroyed).slice(0, 200)}`);
    }
    // read back: the sample holds the original bytes again and none of the run's nodes is left
    const after = await nodes(an, anAcc);
    const sample = after.find((n) => n.id === docx.id);
    if (!sample) problems.push('the sample document is gone');
    else if (sample.blobId !== originalBlob && !(await download(an, anAcc, sample.blobId)).equals(originalBytes)) {
      problems.push(`sample holds blob ${sample.blobId.slice(0, 8)}…, not the original ${originalBlob.slice(0, 8)}…`);
    }
    const left = after.filter((n) => !before.has(n.id));
    if (left.length) problems.push(`${left.length} node(s) from this run still there: ${left.map((n) => n.name).join(', ').slice(0, 200)}`);
    if (problems.length) throw new Error(problems.join('; '));
    cleanupOk = true;
    console.log(`cleanup: sample restored and verified (blob ${sample.blobId.slice(0, 8)}…), ${files.length} file(s) and ${folders.length} folder(s) removed on the server`);
  } catch (e) { console.log(`cleanup FAILED: ${e.message}. Restore anita's "Elementary school template.docx" before the next run.`); }
  fs.writeFileSync(path.join(OUT, 'results.json'), JSON.stringify(results, null, 2));
  const failed = results.filter((r) => !r.ok).length;
  console.log(`office-browser: ${results.length - failed} passed, ${failed} failed${cleanupOk ? '' : ', cleanup FAILED'}; screens in ${OUT}`);
  process.exit(failed || !cleanupOk ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
