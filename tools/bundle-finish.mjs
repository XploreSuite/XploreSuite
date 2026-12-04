#!/usr/bin/env node
// SPDX-License-Identifier: AGPL-3.0-only
// Finish a staged application bundle (a folder about to be zipped) for fast, safe caching:
//
//   node tools/bundle-finish.mjs <staged dir> [--hash] [--keep <relpath>]... [--preload <index.html>]
//                                             [--precompress [--codings br,gz] [--quality 11] [--br-only-over <bytes>]]
//                                             [--report <file.json>]
//
//   --hash        Content-address the scripts, styles and WebAssembly modules: `name.js` becomes
//                 `name.<16 hex>.js` (SHA-256 of the final bytes), and every quoted reference to it in
//                 the bundle's text files is rewritten. Files are processed leaves first, so a file's
//                 hash covers the hashed names it refers to. The server keeps such names for a year
//                 (immutable); the pages that refer to them are revalidated, so an upgrade is seen at once.
//   --keep P      Never rename P (a file other programs load by its fixed name, e.g. office-host.js).
//   --preload P   Add <link rel="modulepreload"> for every module script reachable from the HTML page P, so
//                 the browser fetches the whole module graph in one round trip instead of one per import
//                 level. (The WebAssembly is not preloaded from the page: the page may redirect before its
//                 scripts run, and the loader starts that fetch first thing anyway.)
//   --precompress Write `f.br` (brotli, quality 11, large window) and `f.gz` (gzip -9) next to every
//                 compressible file of at least 1 KiB, when that saves at least 5 percent. The server sends
//                 them with Content-Encoding to a browser that accepts the encoding. --codings br ships brotli only
//                 (every current browser accepts it on HTTPS and localhost); --quality sets brotli's quality.
//   --br-only-over N  A compressible file larger than N bytes ships as `f.br` only: no `f.gz`, and `f` itself
//                 is moved out of the bundle into `<staged dir>.raw/`. The server restores `f` and `f.gz` from
//                 `f.br` when it unpacks the bundle (server/crates/common/src/manager/application.rs
//                 restore_brotli_only), so clients without brotli are still served, and the zip carries one
//                 copy of each large file instead of three. HTML pages always keep their own copy.
//
// Nothing is deleted: renamed files are moved within the staged folder (a fresh copy made by the caller).
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync, renameSync, readdirSync, statSync, existsSync, mkdirSync } from 'node:fs';
import { join, relative, sep, posix, dirname, basename, extname } from 'node:path';
import { brotliCompressSync, gzipSync, constants } from 'node:zlib';

const args = process.argv.slice(2);
const root = args[0];
if (!root || !existsSync(root)) {
  console.error('usage: bundle-finish.mjs <staged dir> [--hash] [--keep <relpath>]... [--preload <index.html>] [--precompress] [--report <file>]');
  process.exit(2);
}
const flag = (f) => args.includes(f);
const values = (f) => args.flatMap((a, i) => (a === f && args[i + 1] ? [args[i + 1]] : []));
const keep = new Set(values('--keep'));
const preloadPages = values('--preload');
const reportPath = values('--report')[0];
const codings = new Set((values('--codings')[0] ?? 'br,gz').split(',').map((c) => c.trim()));
const quality = Number(values('--quality')[0] ?? 11);
const brOnlyOver = values('--br-only-over').length ? Number(values('--br-only-over')[0]) : Infinity;
if (![...codings].every((c) => c === 'br' || c === 'gz') || !(quality >= 1 && quality <= 11) || !(brOnlyOver >= 1024)
    || (brOnlyOver !== Infinity && !codings.has('br'))) {
  console.error('bundle-finish: --codings takes br and/or gz, --quality 1..11, --br-only-over at least 1024 (and needs br)');
  process.exit(2);
}

const HASHED = new Set(['.js', '.mjs', '.css', '.wasm']);
const TEXT = new Set(['.js', '.mjs', '.css', '.html', '.json', '.webmanifest', '.svg', '.txt', '.md', '.map', '.xml', '.tsv']);
const COMPRESSIBLE = new Set([...TEXT, '.wasm', '.ttf', '.otf', '.ico', '.bin', '.csv']);
const isHashedName = (p) => /\.[0-9a-f]{16}\.[a-z0-9]+$/.test(p);

function walk(dir) {
  const out = [];
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    const p = join(dir, e.name);
    if (e.isDirectory()) out.push(...walk(p));
    else if (e.isFile()) out.push(relative(root, p).split(sep).join('/'));
  }
  return out;
}

const report = { hashed: {}, preloaded: [], compressed: [] };
let files = walk(root).filter((f) => !f.endsWith('.br') && !f.endsWith('.gz'));

// ---- content hashes --------------------------------------------------------------------------
if (flag('--hash')) {
  const candidates = files.filter((f) => HASHED.has(extname(f)) && !keep.has(f) && !isHashedName(f));
  const texts = files.filter((f) => TEXT.has(extname(f)));
  // The shortest path suffix that names a candidate uniquely among all files (`web_scripts.js` is in
  // two snippet folders, so it is named by its folder too).
  const suffixOf = new Map();
  for (const f of candidates) {
    const parts = f.split('/');
    for (let n = 1; n <= parts.length; n++) {
      const s = parts.slice(-n).join('/');
      if (files.filter((g) => g === s || g.endsWith('/' + s)).length === 1) {
        suffixOf.set(f, s);
        break;
      }
    }
    if (!suffixOf.has(f)) throw new Error(`no unique name for ${f}`);
  }
  const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  // A reference: the name right after a quote, a bracket or a slash, and right before a quote, a
  // bracket, `?` or `#` (so `x.js` does not match `x.js.map` or `my-x.js`).
  const refRe = (s) => new RegExp(`(?<=['"\`(/])${esc(s)}(?=['"\`)?#])`, 'g');
  const refsOf = (text) => candidates.filter((c) => refRe(suffixOf.get(c)).test(text));
  const done = new Map(); // candidate -> hashed relative path
  const pending = new Set(candidates);
  const contentOf = (f) => readFileSync(join(root, f));
  const rewrite = (f) => {
    if (!TEXT.has(extname(f))) return;
    let text = readFileSync(join(root, f), 'utf8');
    let changed = false;
    for (const [orig, hashed] of done) {
      const re = refRe(suffixOf.get(orig));
      if (re.test(text)) {
        const replacement = suffixOf.get(orig).replace(/[^/]+$/, basename(hashed));
        text = text.replace(refRe(suffixOf.get(orig)), replacement);
        changed = true;
      }
    }
    if (changed) writeFileSync(join(root, f), text);
  };
  for (let round = 0; pending.size; round++) {
    if (round > 64) throw new Error(`reference cycle among: ${[...pending].join(', ')}`);
    const ready = [...pending].filter((f) => {
      if (!TEXT.has(extname(f))) return true;
      const text = contentOf(f).toString('utf8');
      return refsOf(text).every((r) => r === f || !pending.has(r));
    });
    if (!ready.length) throw new Error(`reference cycle among: ${[...pending].join(', ')}`);
    for (const f of ready) {
      rewrite(f);
      const hash = createHash('sha256').update(contentOf(f)).digest('hex').slice(0, 16);
      const ext = extname(f);
      const to = f.slice(0, -ext.length) + '.' + hash + ext;
      renameSync(join(root, f), join(root, to));
      done.set(f, to);
      pending.delete(f);
      report.hashed[f] = to;
    }
  }
  // Every other text file (index.html, kept files, manifests) refers to the final names.
  for (const f of texts) if (!done.has(f)) rewrite(f);
  // A file that is still referred to by an old name would be a broken page: fail the build.
  files = walk(root).filter((f) => !f.endsWith('.br') && !f.endsWith('.gz'));
  for (const f of files.filter((g) => TEXT.has(extname(g)))) {
    const text = readFileSync(join(root, f), 'utf8');
    for (const orig of candidates) {
      // A file naming itself (a comment, a usage example) cannot carry its own hash; that is harmless.
      if (report.hashed[orig] === f) continue;
      if (refRe(suffixOf.get(orig)).test(text)) throw new Error(`${f} still refers to ${orig}`);
    }
  }
}

// ---- module preloads ---------------------------------------------------------------------------
for (const page of preloadPages) {
  const pagePath = join(root, page);
  let html = readFileSync(pagePath, 'utf8');
  const base = dirname(page) === '.' ? '' : dirname(page) + '/';
  const seen = new Set();
  const visit = (rel) => {
    if (seen.has(rel) || !existsSync(join(root, rel))) return;
    seen.add(rel);
    const text = readFileSync(join(root, rel), 'utf8');
    const dir = posix.dirname(rel);
    for (const m of text.matchAll(/(?:\bimport\s*(?:[\w*{}\s,$]+\s*from\s*)?|\bexport\s*[\w*{}\s,$]*\s*from\s*|\bimport\()\s*['"](\.{1,2}\/[^'"]+)['"]/g)) {
      visit(posix.normalize(posix.join(dir, m[1])));
    }
  };
  for (const m of html.matchAll(/<script[^>]*type="module"[^>]*src="([^"]+)"/g)) visit(posix.normalize(posix.join(posix.dirname(page), m[1])));
  const entry = [...seen];
  const links = entry.map((m) => `    <link rel="modulepreload" href="./${posix.relative(base || '.', m)}" />`);
  if (links.length && !html.includes('rel="modulepreload"')) {
    html = html.replace(/(\s*)<\/head>/, `\n    <!-- bundle-finish: the whole module graph in one round trip. -->\n${links.join('\n')}$1</head>`);
    writeFileSync(pagePath, html);
  }
  report.preloaded.push(...entry);
}

// ---- precompression ----------------------------------------------------------------------------
if (flag('--precompress')) {
  let raw = 0, br = 0, gz = 0, brOnlyCount = 0, brOnlyRaw = 0;
  for (const f of files) {
    if (!COMPRESSIBLE.has(extname(f))) continue;
    const data = readFileSync(join(root, f));
    if (data.length < 1024) continue;
    const b = !codings.has('br') ? data : brotliCompressSync(data, {
      params: {
        [constants.BROTLI_PARAM_QUALITY]: quality,
        [constants.BROTLI_PARAM_LGWIN]: 24,
        [constants.BROTLI_PARAM_SIZE_HINT]: data.length,
        [constants.BROTLI_PARAM_MODE]: TEXT.has(extname(f)) ? constants.BROTLI_MODE_TEXT : constants.BROTLI_MODE_GENERIC,
      },
    });
    const worth = (c) => c.length <= data.length * 0.95;
    // Large files ship brotli only; the server restores the plain file and a gzip copy from it.
    const brOnly = data.length > brOnlyOver && extname(f) !== '.html' && worth(b);
    const g = !codings.has('gz') || brOnly ? data : gzipSync(data, { level: 9 });
    if (worth(b)) writeFileSync(join(root, f + '.br'), b);
    if (worth(g)) writeFileSync(join(root, f + '.gz'), g);
    if (brOnly) {
      const away = join(`${root}.raw`, f);
      mkdirSync(dirname(away), { recursive: true });
      renameSync(join(root, f), away);
      brOnlyCount++; brOnlyRaw += data.length;
    }
    if (worth(b) || worth(g)) {
      raw += data.length; br += worth(b) ? b.length : data.length; gz += worth(g) ? g.length : data.length;
      report.compressed.push({ file: f, raw: data.length, br: worth(b) ? b.length : null, gz: worth(g) ? g.length : null,
        // For a brotli-only file, what the server's own gzip copy (level 6) will weigh, for the size budgets.
        ...(brOnly ? { stored: 'br', gzServed: codings.has('gz') ? gzipSync(data, { level: 6 }).length : null } : {}) });
    }
  }
  console.log(`bundle-finish: precompressed ${report.compressed.length} files: ${raw} -> br ${br}, gz ${gz} bytes`);
  if (brOnlyCount) console.log(`bundle-finish: ${brOnlyCount} files over ${brOnlyOver} bytes (${brOnlyRaw} bytes) ship as .br only`);
}

if (reportPath) writeFileSync(reportPath, JSON.stringify(report, null, 1) + '\n');
for (const [a, b] of Object.entries(report.hashed)) console.log(`bundle-finish: ${a} -> ${b}`);
