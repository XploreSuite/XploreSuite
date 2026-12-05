#!/usr/bin/env node
// SPDX-License-Identifier: AGPL-3.0-only
//
// Static export of the component gallery: ONE self-contained HTML file (the generated token CSS, the
// library stylesheet and the gallery's markup inlined; the five UI fonts and Sora from Google Fonts,
// the only outside request) that shows every component in every theme x mode without the server.
// Run on a build machine against a running gallery (dev server or a NEXT_PUBLIC_XS_UI_GALLERY=1 build):
//
//   node scripts/ui-gallery-export.mjs --base=http://127.0.0.1:3077 --out=../build/ui-gallery-export/index.html \
//        [--images=comparisons]   (relative folder of comparison PNGs to show at the end, if present)
//
// The page: header with Theme / Light-Dark / "One theme" vs "All 10" controls (a few lines of plain
// script that switch data attributes; nothing else runs), the table of contents, and every section with
// all ten cells rendered once; the single view only hides the other nine cells.
import { chromium } from "playwright";
import { readFileSync, writeFileSync, mkdirSync, readdirSync, existsSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const web = resolve(here, "..");
const repo = resolve(web, "..");
const args = Object.fromEntries(process.argv.slice(2).map((a) => a.replace(/^--/, "").split("=")).map(([k, ...v]) => [k, v.join("=") || "1"]));
const base = args.base || "http://127.0.0.1:3077";
const out = resolve(args.out || join(repo, "build", "ui-gallery-export", "index.html"));
mkdirSync(dirname(out), { recursive: true });

// CSS: tokens (without the self-hosted @font-face rules), the library (imports resolved), the gallery page.
function inlineImports(file) {
  const css = readFileSync(file, "utf8");
  return css.replace(/@import\s+"\.\/([^"]+)";/g, (_, f) => inlineImports(join(dirname(file), f)));
}
const tokens = readFileSync(join(repo, "brand", "dist", "xploresuite", "xs-tokens.css"), "utf8").replace(/@font-face\s*\{[^}]*\}/g, "");
const library = inlineImports(join(web, "components", "ui", "styles", "xs-ui.css"));
const galleryCss = readFileSync(join(web, "components", "ui", "gallery", "gallery.css"), "utf8");
const exportCss = `
/* static export: the single view hides the other nine cells of each section */
.xs-gal[data-view="single"] .xs-gal-cell { display: none; }
.xs-gal[data-view="single"] .xs-gal-cell[data-show] { display: block; }
.xs-gal[data-view="single"] .xs-gal-cell > .xs-gal-cell-label { display: none; }
.xs-gal-cmp { display: grid; gap: 16px; }
.xs-gal-cmp figure { margin: 0; }
.xs-gal-cmp img { max-width: 100%; border: 1px solid var(--xs-c-border); border-radius: 8px; }
.xs-gal-cmp figcaption { font-size: 13px; color: var(--xs-c-muted); margin-bottom: 4px; }
`;

const fonts =
  "https://fonts.googleapis.com/css2?family=Sora:wght@400;600;700&family=Inter:wght@400;500;600;700&family=IBM+Plex+Sans:wght@400;500;600;700&family=Plus+Jakarta+Sans:wght@400;500;600;700&family=Albert+Sans:wght@400;500;600;700&family=Source+Sans+3:wght@400;500;600;700&display=swap";

const browser = await chromium.launch();
let body;
try {
  const page = await browser.newPage({ viewport: { width: 1500, height: 1000 } });
  await page.goto(`${base}/${args.locale || "en"}/ui?view=matrix&theme=calm-indigo&mode=light`, { waitUntil: "load", timeout: 300000 });
  await page.waitForSelector("[data-gallery-ready]", { timeout: 300000 });
  await page.waitForTimeout(1500);
  body = await page.evaluate(async () => {
    const root = document.querySelector(".xs-gal").cloneNode(true);
    root.querySelectorAll("script").forEach((s) => s.remove());
    // the export is one file: same-origin images (the logo mark, app marks) become data: URLs
    const cache = new Map();
    for (const img of root.querySelectorAll("img[src]")) {
      const url = new URL(img.getAttribute("src"), location.href);
      if (url.origin !== location.origin) continue;
      if (!cache.has(url.href)) {
        const blob = await (await fetch(url.href)).blob();
        cache.set(url.href, await new Promise((ok) => { const r = new FileReader(); r.onload = () => ok(r.result); r.readAsDataURL(blob); }));
      }
      img.setAttribute("src", cache.get(url.href));
      img.removeAttribute("srcset");
    }
    // the live header controls need React; the export puts its own in their place
    root.querySelector(".xs-gal-head").innerHTML = "<!--controls-->";
    return root.outerHTML;
  });
} finally {
  await browser.close();
}

// Each inlined image once: <img data-xs-src="n"> plus one map the page script fills in at load
// (the logo mark appears in hundreds of cells).
const imgData = [];
body = body.replace(/src="(data:[^"]+)"/g, (_, d) => {
  let i = imgData.indexOf(d);
  if (i < 0) i = imgData.push(d) - 1;
  return `data-xs-src="${i}"`;
});
const imgScript = `(function(){var D=${JSON.stringify(imgData)};document.querySelectorAll('img[data-xs-src]').forEach(function(i){i.src=D[+i.getAttribute('data-xs-src')]})})();`;

const THEMES = [
  ["calm-indigo", "Calm Indigo"],
  ["crisp-grid", "Crisp Grid"],
  ["friendly-rounded", "Friendly Rounded"],
  ["bold-navy", "Bold Navy"],
  ["paper-ink", "Paper & Ink"],
];
const controls = `<h1>XploreSuite components</h1>
<label class="xs-field" style="flex-direction:row;align-items:center;gap:8px"><span class="xs-label">Theme</span>
<span class="xs-select-native"><select class="xs-input" data-size="sm" id="g-theme" aria-label="Theme">${THEMES.map(([id, n]) => `<option value="${id}">${n}</option>`).join("")}</select>
<svg class="xs-ic" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 9l6 6 6-6"/></svg></span></label>
<div class="xs-btn-group" data-attached role="group" aria-label="Mode"><button type="button" class="xs-btn" data-size="sm" data-mode="light">Light</button><button type="button" class="xs-btn" data-size="sm" data-mode="dark">Dark</button></div>
<div class="xs-btn-group" data-attached role="group" aria-label="View"><button type="button" class="xs-btn" data-size="sm" data-view="single">One theme</button><button type="button" class="xs-btn" data-size="sm" data-view="matrix">All 10</button></div>`;

const script = `(function(){var g=document.querySelector('.xs-gal'),h=document.documentElement,F=${JSON.stringify(
  Object.fromEntries(THEMES.map(([id]) => [id, null])),
)};var st={theme:'calm-indigo',mode:'light',view:'single'};try{var q=new URLSearchParams(location.search);if(F.hasOwnProperty(q.get('theme')))st.theme=q.get('theme');if(q.get('mode')==='dark')st.mode='dark';if(q.get('view')==='matrix')st.view='matrix'}catch(e){}
function apply(){[g,h].forEach(function(el){el.setAttribute('data-xs-theme',st.theme);el.setAttribute('data-xs-mode',st.mode)});h.classList.toggle('dark',st.mode==='dark');g.setAttribute('data-view',st.view);
document.querySelectorAll('.xs-gal-cell').forEach(function(c){var p=(c.getAttribute('data-cell')||'').split('--');if(p[1]===st.theme&&p[2]===st.mode)c.setAttribute('data-show','');else c.removeAttribute('data-show')});
document.getElementById('g-theme').value=st.theme;document.querySelectorAll('[data-mode]').forEach(function(b){var on=b.getAttribute('data-mode')===st.mode;b.setAttribute('data-variant',on?'primary':'secondary');b.setAttribute('aria-pressed',on)});
document.querySelectorAll('.xs-gal-head [data-view]').forEach(function(b){var on=b.getAttribute('data-view')===st.view;b.setAttribute('data-variant',on?'primary':'secondary');b.setAttribute('aria-pressed',on)});
try{history.replaceState(null,'','?theme='+st.theme+'&mode='+st.mode+(st.view==='matrix'?'&view=matrix':''))}catch(e){}}
document.getElementById('g-theme').addEventListener('change',function(e){st.theme=e.target.value;apply()});
document.querySelectorAll('[data-mode]').forEach(function(b){b.addEventListener('click',function(){st.mode=b.getAttribute('data-mode');apply()})});
document.querySelectorAll('.xs-gal-head [data-view]').forEach(function(b){b.addEventListener('click',function(){st.view=b.getAttribute('data-view');apply()})});apply()})();`;

let cmp = "";
if (args.images) {
  const dir = resolve(dirname(out), args.images);
  if (existsSync(dir)) {
    const imgs = readdirSync(dir).filter((f) => f.endsWith(".png")).sort();
    if (imgs.length) {
      cmp = `<section class="xs-gal-section" id="comparisons"><header><h2>Mock and library side by side</h2><p>Left: the approved style mock. Right: the library component, rendered by the web app.</p></header><div class="xs-gal-cmp">${imgs
        .map((f) => `<figure><figcaption>${f.replace(/\.png$/, "").replace(/[-_]/g, " ")}</figcaption><img src="${args.images}/${f}" alt="${f.replace(/\.png$/, "").replace(/[-_]/g, " ")}" loading="lazy"></figure>`)
        .join("")}</div></section>`;
    }
  }
}

const html = `<!DOCTYPE html>
<html lang="en-IN" data-xs-theme="calm-indigo" data-xs-mode="light" class="light">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>XploreSuite components</title>
<link rel="icon" href="data:,">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="stylesheet" href="${fonts}">
<style>
${tokens}
${library}
${galleryCss}
${exportCss}
body { margin: 0; }
</style>
</head>
<body>
${body.replace("<!--controls-->", controls).replace('<main class="xs-gal-main">', `<main class="xs-gal-main">`).replace(/<\/main>/, `${cmp}</main>`)}
<script>${imgScript}</script>
<script>${script}</script>
</body>
</html>
`;
writeFileSync(out, html);
console.log(`ui-gallery-export: ${out} (${(Buffer.byteLength(html) / 1024).toFixed(0)} KB)`);
