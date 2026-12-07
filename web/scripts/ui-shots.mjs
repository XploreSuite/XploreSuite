#!/usr/bin/env node
// SPDX-License-Identifier: AGPL-3.0-only
//
// Screenshots for the component library's visual checks (run on a build machine: it starts Chromium).
//
//   gallery cell:   node scripts/ui-shots.mjs gallery --base=http://127.0.0.1:3077 --only=button \
//                        --theme=calm-indigo --mode=dark --out=shots/button-ci-d.png
//                   (--view=matrix for all ten; --full for the whole page; --width=1400)
//   mock element:   node scripts/ui-shots.mjs mock --theme=1 --mode=light --selector=".btn-p" \
//                        --out=.../mock-btn-ci-l.png [--pad=8] [--index=0] [--width=1500]
//                   Renders brand/style-options/index.html (the five style mocks; --theme 1..5 in
//                   page order: calm-indigo, crisp-grid, friendly-rounded, bold-navy, paper-ink) and
//                   crops the element inside that theme's light or dark mock.
//   side by side:   node scripts/ui-shots.mjs pair --left=a.png --right=b.png --out=c.png --label="..." \
//                        [--left-label=BEFORE --right-label=AFTER]
//                   Each picture's caption is its side's label and --label (MOCK / LIBRARY unless
//                   --left-label/--right-label say otherwise: BEFORE / AFTER for a before/after pair).
//
// Uses the Playwright Chromium already installed for the web e2e suite. Local files and 127.0.0.1 only,
// except the mock page's Google Fonts stylesheet.
import { chromium } from "playwright";
import { mkdirSync, readFileSync } from "node:fs";
import { dirname, resolve, join } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const args = Object.fromEntries(
  process.argv.slice(3).map((a) => {
    const m = a.match(/^--([^=]+)(?:=(.*))?$/);
    return m ? [m[1], m[2] ?? "1"] : [a, "1"];
  }),
);
const cmd = process.argv[2];
const out = args.out && resolve(args.out);
if (out) mkdirSync(dirname(out), { recursive: true });
const THEMES = ["calm-indigo", "crisp-grid", "friendly-rounded", "bold-navy", "paper-ink"];

async function withPage(width, fn) {
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage({ viewport: { width: Number(width || 1400), height: 900 }, deviceScaleFactor: Number(args.scale || 2) });
    if (args.reduced) await page.emulateMedia({ reducedMotion: "reduce" });
    return await fn(page);
  } finally {
    await browser.close();
  }
}

// Clip screenshot of an element (not locator.screenshot: that waits for "stable", which a spinner or
// shimmer inside the element can keep from happening). Taller than the viewport: full-page clip.
async function shotOf(page, loc, pad) {
  await loc.scrollIntoViewIfNeeded().catch(() => {});
  const box = await loc.evaluate((el) => {
    const r = el.getBoundingClientRect();
    return { x: r.left + window.scrollX, y: r.top + window.scrollY, width: r.width, height: r.height };
  });
  await page.screenshot({
    path: out,
    fullPage: true,
    clip: { x: Math.max(0, box.x - pad), y: Math.max(0, box.y - pad), width: box.width + 2 * pad, height: box.height + 2 * pad },
  });
}

async function gallery() {
  const base = args.base || "http://127.0.0.1:3077";
  const locale = args.locale || "en";
  const q = new URLSearchParams();
  q.set("theme", args.theme || "calm-indigo");
  q.set("mode", args.mode || "light");
  if (args.view) q.set("view", args.view);
  if (args.only) q.set("only", args.only);
  const url = `${base}/${locale}/ui?${q}`;
  await withPage(args.width, async (page) => {
    await page.goto(url, { waitUntil: "load", timeout: 300000 });
    await page.waitForSelector("[data-gallery-ready]", { timeout: 180000 });
    await page.evaluate(() => document.fonts.ready);
    await page.waitForTimeout(Number(args.wait || 400));
    if (args.full) {
      await page.screenshot({ path: out, fullPage: true });
    } else {
      const sel = args.only && !args.view ? `[data-cell^="${args.only.split(",")[0]}--"]` : ".xs-gal-main";
      await shotOf(page, page.locator(sel).first(), 0);
    }
  });
  console.log(out);
}

async function mock() {
  const file = resolve(args.file || join(here, "..", "..", "brand", "style-options", "index.html"));
  const theme = Number(args.theme || 1);
  const dark = args.mode === "dark";
  await withPage(args.width || 1500, async (page) => {
    await page.goto("file://" + file, { waitUntil: "load", timeout: 120000 });
    await page.evaluate(() => document.fonts.ready);
    const mockSel = `#style-${theme} .mock${dark ? ".dark" : ":not(.dark)"}`;
    if (args.open) {
      // open the menu, dialog or toast first (data-act names in brand/style-options/src/build.mjs)
      await page.locator(`${mockSel} [data-act="${args.open}"]`).first().click();
      await page.waitForTimeout(600);
    }
    const target = args.selector ? page.locator(`${mockSel} ${args.selector}`).nth(Number(args.index || 0)) : page.locator(mockSel);
    if ((await target.count()) === 0) throw new Error(`no element for ${args.selector} in ${mockSel}`);
    await shotOf(page, target, Number(args.pad ?? 8));
  });
  console.log(out);
}

async function pair() {
  const a = readFileSync(resolve(args.left)).toString("base64");
  const b = readFileSync(resolve(args.right)).toString("base64");
  // captions are text: escaped, never markup
  const esc = (t) => String(t).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
  const label = esc(args.label || "");
  const leftLabel = esc(args["left-label"] || "MOCK");
  const rightLabel = esc(args["right-label"] || "LIBRARY");
  const html = `<!doctype html><body style="margin:0;font:13px system-ui;background:#888">
<div style="display:flex;gap:16px;padding:12px;align-items:flex-start">
<figure style="margin:0;background:#fff;padding:8px"><figcaption>${leftLabel} ${label}</figcaption><img style="display:block;max-width:900px" src="data:image/png;base64,${a}"></figure>
<figure style="margin:0;background:#fff;padding:8px"><figcaption>${rightLabel} ${label}</figcaption><img style="display:block;max-width:900px" src="data:image/png;base64,${b}"></figure>
</div></body>`;
  await withPage(2000, async (page) => {
    await page.setContent(html);
    await page.waitForTimeout(100);
    await page.locator("body > div").screenshot({ path: out });
  });
  console.log(out);
}

const run = { gallery, mock, pair }[cmd];
if (!run) {
  console.error("usage: ui-shots.mjs gallery|mock|pair --out=... (see the header)");
  process.exit(2);
}
run().catch((e) => {
  console.error(e);
  process.exit(1);
});
export { THEMES };
