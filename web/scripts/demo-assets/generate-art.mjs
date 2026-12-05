#!/usr/bin/env node
// SPDX-License-Identifier: AGPL-3.0-only
//
// Draw the demo's people and photos: XploreSuite's own illustrations, made here from code, so no
// photograph or stock image of anyone goes into the repository.
//
//   node scripts/demo-assets/generate-art.mjs [publicDir]
//
// Writes, under public/ (or publicDir):
//   demo/portraits/<slug>.svg   one head-and-shoulders illustration per person of the demo cast
//                               (lib/demo/fixtures/people.ts, read for the slugs)
//   demo/avatars/01..24.svg     the same kind of illustration, a pool for the dev mock server's
//                               contacts and sample senders (app/api/dev-jmap, components/ui/avatar.tsx)
//   demo/vacation.jpg, team-photo.jpg, wedding-001.jpg, wedding-014-mom-dad.jpg,
//   wedding-038-the-toast.jpg   flat illustrated "photos" for the demo's photo attachments and the
//                               Files app's Photos folder
//
// Every shape and colour comes from a seed (the slug or a fixed number), so a rerun draws the same
// pictures. The JPEGs are rasterised here (2x supersampled) and encoded by ffmpeg (FFMPEG overrides
// the path; -bitexact, no metadata). The output is committed; after a rerun, put the new JPEG byte
// sizes into lib/demo/fixtures/assets.ts (the fixture test compares them).
import { spawnSync } from "node:child_process";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const WEB = resolve(here, "..", "..");
const PUBLIC = resolve(process.argv[2] || join(WEB, "public"));
const FFMPEG = process.env.FFMPEG || "ffmpeg";

// ── Seeds and colours ──────────────────────────────────────────────────
function hashOf(text) {
  let h = 2166136261;
  for (const ch of text) h = Math.imul(h ^ ch.codePointAt(0), 16777619);
  return h >>> 0;
}
function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const pick = (r, list) => list[Math.floor(r() * list.length)];
const hex = (c) => [parseInt(c.slice(1, 3), 16), parseInt(c.slice(3, 5), 16), parseInt(c.slice(5, 7), 16)];

const SKIN = ["#f6d5bd", "#eebf9c", "#d9a27c", "#c68863", "#a86b4c", "#8a5638", "#6e4630", "#4f3222"];
const HAIR = ["#1f1a17", "#3b2a20", "#5a3b26", "#8a5a33", "#b7864f", "#d9b778", "#9a9a9a", "#d8d4cc", "#6b2f24"];
const CLOTHES = ["#2f4b7c", "#3f7d6e", "#b5523b", "#6b4c9a", "#c28a2e", "#37474f", "#8c3f5d", "#4c7a9b", "#5c6b2e"];
const BACKDROP = ["#dbe7f3", "#e7e0f3", "#f3e4d9", "#dcefe4", "#f3ecd2", "#e9e4dc", "#d9ecef", "#f2dde3"];
const HAIRSTYLES = ["short", "long", "bun", "curly", "side", "bald", "bob"];

// ── People as SVG ──────────────────────────────────────────────────────
function personSpec(seed) {
  const r = rng(seed);
  return {
    bg: pick(r, BACKDROP),
    skin: pick(r, SKIN),
    hair: pick(r, HAIR),
    clothes: pick(r, CLOTHES),
    style: pick(r, HAIRSTYLES),
    collar: r() < 0.5,
  };
}

function hairBack(s) {
  switch (s.style) {
    case "long": return `<path d="M76 118c0-40 22-66 52-66s52 26 52 66v86H76z" fill="${s.hair}"/>`;
    case "bob": return `<path d="M80 116c0-38 20-62 48-62s48 24 48 62v34c0 8-6 12-14 12H94c-8 0-14-4-14-12z" fill="${s.hair}"/>`;
    case "bun": return `<circle cx="128" cy="50" r="20" fill="${s.hair}"/>`;
    default: return "";
  }
}
function hairFront(s) {
  switch (s.style) {
    case "short": return `<path d="M88 104c0-30 18-48 40-48s40 18 40 48c-8-14-22-20-40-20s-32 6-40 20z" fill="${s.hair}"/>`;
    case "side": return `<path d="M88 108c0-32 18-52 42-52 22 0 38 18 38 46-18-4-40-14-52-28-6 14-16 26-28 34z" fill="${s.hair}"/>`;
    case "curly": return [[96, 86, 16], [112, 70, 17], [132, 64, 18], [151, 72, 17], [164, 90, 15], [90, 106, 12], [166, 108, 12]]
      .map(([x, y, rr]) => `<circle cx="${x}" cy="${y}" r="${rr}" fill="${s.hair}"/>`).join("");
    case "long": case "bob": case "bun": return `<path d="M88 106c0-30 18-50 40-50s40 20 40 50c-10-16-24-24-40-24s-30 8-40 24z" fill="${s.hair}"/>`;
    default: return "";
  }
}

function personSvg(seed, label) {
  const s = personSpec(seed);
  const collar = s.collar ? `<path d="M108 182l20 24 20-24" fill="none" stroke="#ffffff" stroke-opacity=".75" stroke-width="6" stroke-linejoin="round"/>` : "";
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 256 256" width="256" height="256">
<!-- ${label}: an illustration drawn by web/scripts/demo-assets/generate-art.mjs (XploreSuite, AGPL-3.0-only) -->
<rect width="256" height="256" fill="${s.bg}"/>
${hairBack(s)}
<path d="M40 256c0-50 38-82 88-82s88 32 88 82z" fill="${s.clothes}"/>
<path d="M112 150h32v34c0 9-7 16-16 16s-16-7-16-16z" fill="${s.skin}"/>
<path d="M112 172c10 6 22 6 32 0v-8h-32z" fill="#000000" fill-opacity=".08"/>
${collar}
<ellipse cx="128" cy="112" rx="40" ry="48" fill="${s.skin}"/>
${hairFront(s)}
</svg>
`;
}

// ── A tiny rasteriser for the photos ──────────────────────────────────
const SS = 2; // supersampling factor; ffmpeg scales down with an area filter
class Canvas {
  constructor(w, h) {
    this.w = w * SS;
    this.h = h * SS;
    this.px = new Float32Array(this.w * this.h * 3);
  }
  blend(i, c, a) {
    const p = i * 3;
    this.px[p] += (c[0] - this.px[p]) * a;
    this.px[p + 1] += (c[1] - this.px[p + 1]) * a;
    this.px[p + 2] += (c[2] - this.px[p + 2]) * a;
  }
  // per-pixel fill from a function of (x, y) in design units returning [r,g,b]
  fill(fn) {
    for (let y = 0; y < this.h; y++) for (let x = 0; x < this.w; x++) this.blend(y * this.w + x, fn(x / SS, y / SS), 1);
  }
  // region given as "is (x, y) inside" over a bounding box in design units
  region(x0, y0, x1, y1, inside, color, alpha = 1) {
    const c = typeof color === "string" ? hex(color) : color;
    const ax = Math.max(0, Math.floor(x0 * SS)), bx = Math.min(this.w, Math.ceil(x1 * SS));
    const ay = Math.max(0, Math.floor(y0 * SS)), by = Math.min(this.h, Math.ceil(y1 * SS));
    for (let y = ay; y < by; y++) for (let x = ax; x < bx; x++) {
      const v = inside((x + 0.5) / SS, (y + 0.5) / SS);
      if (v) this.blend(y * this.w + x, c, alpha * (v === true ? 1 : v));
    }
  }
  ellipse(cx, cy, rx, ry, color, alpha = 1) {
    this.region(cx - rx, cy - ry, cx + rx, cy + ry, (x, y) => ((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2 <= 1, color, alpha);
  }
  circle(cx, cy, r, color, alpha = 1) { this.ellipse(cx, cy, r, r, color, alpha); }
  // soft glow: alpha falls off from the centre
  glow(cx, cy, r, color, alpha) {
    this.region(cx - r, cy - r, cx + r, cy + r, (x, y) => {
      const d = Math.hypot(x - cx, y - cy) / r;
      return d < 1 ? (1 - d) ** 2 : 0;
    }, color, alpha);
  }
  rect(x, y, w, h, color, alpha = 1, radius = 0) {
    this.region(x, y, x + w, y + h, (px, py) => {
      if (!radius) return true;
      const dx = Math.max(x + radius - px, 0, px - (x + w - radius));
      const dy = Math.max(y + radius - py, 0, py - (y + h - radius));
      return dx * dx + dy * dy <= radius * radius;
    }, color, alpha);
  }
  poly(points, color, alpha = 1) {
    const xs = points.map((p) => p[0]), ys = points.map((p) => p[1]);
    this.region(Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys), (x, y) => {
      let inside = false;
      for (let i = 0, j = points.length - 1; i < points.length; j = i++) {
        const [xi, yi] = points[i], [xj, yj] = points[j];
        if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
      }
      return inside;
    }, color, alpha);
  }
  // everything below the curve y = top(x), down to y = bottom
  below(top, bottom, color, alpha = 1) {
    this.region(0, 0, this.w / SS, bottom, (x, y) => y >= top(x), color, alpha);
  }
  rgb() {
    const out = Buffer.alloc(this.w * this.h * 3);
    for (let i = 0; i < out.length; i++) out[i] = Math.max(0, Math.min(255, Math.round(this.px[i])));
    return out;
  }
}

const mix = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const vgrad = (stops) => (_x, y) => {
  for (let i = 1; i < stops.length; i++) {
    if (y <= stops[i][0]) {
      const [y0, c0] = stops[i - 1], [y1, c1] = stops[i];
      return mix(hex(c0), hex(c1), Math.max(0, (y - y0) / (y1 - y0)));
    }
  }
  return hex(stops[stops.length - 1][1]);
};
const ridge = (base, waves) => (x) => base + waves.reduce((s, [amp, len, ph]) => s + amp * Math.sin(x / len + ph), 0);

// A person seen from the front, for group pictures: shoulders, neck, head, hair.
function bust(cv, cx, top, size, spec) {
  const u = size / 100;
  if (spec.veil) cv.rect(cx - 44 * u, top - 8 * u, 88 * u, 150 * u, "#ffffff", 0.6, 40 * u);
  if (spec.style === "long" || spec.style === "bob") cv.rect(cx - 30 * u, top + 6 * u, 60 * u, (spec.style === "long" ? 78 : 52) * u, spec.hair, 1, 26 * u);
  if (spec.style === "bun") cv.circle(cx, top - 4 * u, 13 * u, spec.hair);
  cv.ellipse(cx, top + 118 * u, 62 * u, 46 * u, spec.clothes);
  cv.rect(cx - 11 * u, top + 52 * u, 22 * u, 26 * u, spec.skin, 1, 6 * u);
  cv.ellipse(cx, top + 30 * u, 27 * u, 33 * u, spec.skin);
  if (spec.style === "curly") for (const [dx, dy, r] of [[-18, 4, 11], [-6, -4, 12], [8, -4, 12], [20, 4, 11]]) cv.circle(cx + dx * u, top + dy * u, r * u, spec.hair);
  else if (spec.style !== "bald") cv.ellipse(cx, top + 6 * u, 28 * u, 15 * u, spec.hair);
}

function bokeh(cv, r, n, w, h, colors, maxR) {
  for (let i = 0; i < n; i++) {
    const x = r() * w, y = r() * h, rad = maxR * (0.3 + r() * 0.7);
    cv.circle(x, y, rad, pick(r, colors), 0.08 + r() * 0.18);
  }
}

const W = 1600, H = 1067;
const SCENES = {
  // A lake between mountains at sunset (the demo calls it lake-como.jpg).
  "vacation.jpg": () => {
    const cv = new Canvas(W, H);
    cv.fill(vgrad([[0, "#2e4a7d"], [330, "#7d6fa6"], [560, "#f0a46b"], [660, "#f8d49b"], [H, "#f8d49b"]]));
    cv.glow(1080, 500, 360, hex("#ffe3b0"), 0.45);
    cv.circle(1080, 500, 74, "#fff3d6");
    cv.below(ridge(500, [[38, 120, 0.4], [22, 47, 1.3], [9, 19, 0.2]]), 700, "#8a74a6");
    cv.below(ridge(560, [[52, 150, 2.1], [18, 53, 0.7], [7, 17, 1.9]]), 700, "#5a4f82");
    cv.below(ridge(640, [[30, 210, 4.0], [10, 41, 2.2]]), 700, "#343a5e");
    cv.rect(0, 668, W, H - 668, "#2c4a6e");
    cv.region(0, 668, W, H, (_x, y) => 0.85 * (1 - (y - 668) / (H - 668)) ** 1.5, hex("#f0b07a"));
    const r = rng(7);
    for (let i = 0; i < 46; i++) {
      const y = 680 + i * 8 + r() * 4, half = 120 * (1 - i / 50) * (0.5 + r() * 0.6);
      cv.rect(1080 - half + (r() - 0.5) * 40, y, half * 2, 3, "#fff1cf", 0.55 * (1 - i / 46));
    }
    cv.poly([[380, 820], [520, 820], [500, 846], [400, 846]], "#1f2740");
    cv.poly([[446, 820], [446, 742], [496, 812]], "#f3ead8", 0.95);
    return cv;
  },
  // Six colleagues in front of a window (team-offsite.jpg).
  "team-photo.jpg": () => {
    const cv = new Canvas(W, H);
    cv.fill(vgrad([[0, "#f3ede3"], [H, "#e4d8c4"]]));
    cv.rect(220, 90, 1160, 520, "#cfe2ef", 1, 18);
    cv.rect(220, 90, 1160, 520, "#ffffff", 0.25, 18);
    cv.rect(792, 90, 16, 520, "#e9dfcf");
    cv.below(ridge(470, [[30, 90, 1.0], [12, 33, 0.3]]), 610, "#a9c6b4", 0.8);
    cv.circle(140, 640, 70, "#5f8f5a"); cv.circle(100, 600, 50, "#6fa26a"); cv.rect(110, 680, 64, 110, "#b5764c", 1, 8);
    const r = rng(11);
    const people = Array.from({ length: 6 }, (_, i) => personSpec(1000 + i * 37));
    [[460, 250], [800, 230], [1140, 250]].forEach(([x, y], i) => bust(cv, x, y, 230, people[i]));
    [[300, 420], [640, 440], [980, 430], [1300, 420]].slice(0, 3).forEach(([x, y], i) => bust(cv, x + 60, y, 250, people[3 + i]));
    cv.rect(0, 900, W, H - 900, "#7a5a3f");
    cv.rect(0, 900, W, 14, "#5f4430");
    for (let i = 0; i < 5; i++) cv.circle(260 + i * 270 + r() * 40, 952, 26, "#f6f1e8");
    return cv;
  },
  // The couple under a floral arch (wedding-001.jpg).
  "wedding-001.jpg": () => {
    const cv = new Canvas(W, H);
    cv.fill(vgrad([[0, "#f9e7e7"], [H, "#f1d3d6"]]));
    const r = rng(21);
    for (let i = 0; i <= 60; i++) {
      const a = Math.PI + (i / 60) * Math.PI, x = 800 + Math.cos(a) * 470, y = 760 + Math.sin(a) * 560;
      cv.circle(x + (r() - 0.5) * 30, y + (r() - 0.5) * 30, 34 + r() * 22, "#7fa77a", 0.9);
      cv.circle(x + (r() - 0.5) * 40, y + (r() - 0.5) * 40, 22 + r() * 16, pick(r, ["#f4b6c2", "#ffffff", "#e88ea4", "#f8d7a8"]));
    }
    for (const side of [-1, 1]) cv.rect(800 + side * 470 - 30, 740, 60, H - 740, "#7fa77a", 0.9, 20);
    bust(cv, 680, 330, 300, { ...personSpec(2101), style: "long", clothes: [248, 246, 240], veil: true });
    bust(cv, 940, 310, 310, { ...personSpec(2207), style: "short", clothes: [42, 46, 60] });
    cv.poly([[915, 470], [965, 470], [940, 520]], "#f8f8f8");
    cv.rect(0, 960, W, H - 960, "#e7c2c8");
    return cv;
  },
  // Two parents of the couple among the lights (wedding-014-mom-dad.jpg).
  "wedding-014-mom-dad.jpg": () => {
    const cv = new Canvas(W, H);
    cv.fill(vgrad([[0, "#f1e2c9"], [H, "#d9bf99"]]));
    bokeh(cv, rng(31), 70, W, H * 0.8, [hex("#fff6e0"), hex("#ffd9a0"), hex("#ffffff")], 70);
    bust(cv, 620, 300, 330, { ...personSpec(3101), style: "bob", hair: [216, 212, 204], clothes: [140, 63, 93] });
    bust(cv, 960, 270, 350, { ...personSpec(3203), style: "short", hair: [154, 154, 154], clothes: [47, 75, 124] });
    cv.poly([[935, 455], [985, 455], [960, 505]], "#f8f8f8");
    cv.rect(0, 1000, W, H - 1000, "#b8946a");
    return cv;
  },
  // Raised glasses at the toast (wedding-038-the-toast.jpg).
  "wedding-038-the-toast.jpg": () => {
    const cv = new Canvas(W, H);
    cv.fill(vgrad([[0, "#2a1c2e"], [H, "#4a2b3a"]]));
    bokeh(cv, rng(41), 90, W, H, [hex("#ffd27a"), hex("#ffb84d"), hex("#fff0c8")], 60);
    cv.glow(800, 330, 420, hex("#ffd98a"), 0.35);
    const glass = (cx, top, tilt) => {
      const t = (x, y) => [cx + (x * Math.cos(tilt) - y * Math.sin(tilt)), top + (x * Math.sin(tilt) + y * Math.cos(tilt))];
      cv.poly([t(-60, 0), t(60, 0), t(26, 230), t(-26, 230)], "#ffffff", 0.22);
      cv.poly([t(-52, 40), t(52, 40), t(25, 226), t(-25, 226)], "#f2cf6e", 0.85);
      cv.poly([t(-7, 230), t(7, 230), t(7, 420), t(-7, 420)], "#ffffff", 0.35);
      cv.poly([t(-60, 420), t(60, 420), t(60, 434), t(-60, 434)], "#ffffff", 0.35);
      cv.poly([t(-60, 0), t(60, 0), t(60, 6), t(-60, 6)], "#ffffff", 0.7);
    };
    glass(560, 330, 0.32);
    glass(700, 280, 0.12);
    glass(900, 280, -0.12);
    glass(1040, 330, -0.32);
    const r = rng(43);
    for (let i = 0; i < 24; i++) cv.circle(800 + (r() - 0.5) * 300, 260 + (r() - 0.5) * 140, 3 + r() * 5, "#fff6d8", 0.9);
    return cv;
  },
};

// ── Write ──────────────────────────────────────────────────────────────
function cast() {
  const src = readFileSync(join(WEB, "lib", "demo", "fixtures", "people.ts"), "utf8");
  const slugs = [...src.matchAll(/= p\('([^']+)', '([^']+)', [^\n]*?, '([a-z-]+)'\);/g)].map((m) => [m[3], `${m[1]} ${m[2]}`]);
  if (slugs.length < 20) throw new Error(`generate-art: found only ${slugs.length} people in people.ts`);
  return new Map(slugs);
}

const written = [];
mkdirSync(join(PUBLIC, "demo", "portraits"), { recursive: true });
for (const [slug, name] of cast()) {
  const file = join(PUBLIC, "demo", "portraits", `${slug}.svg`);
  writeFileSync(file, personSvg(hashOf(slug), `${name} (demo person)`));
  written.push(file);
}
mkdirSync(join(PUBLIC, "demo", "avatars"), { recursive: true });
for (let i = 1; i <= 24; i++) {
  const id = String(i).padStart(2, "0");
  const file = join(PUBLIC, "demo", "avatars", `${id}.svg`);
  writeFileSync(file, personSvg(hashOf(`sample-${id}`), `sample person ${id}`));
  written.push(file);
}
for (const [name, draw] of Object.entries(SCENES)) {
  const cv = draw();
  const file = join(PUBLIC, "demo", name);
  const res = spawnSync(FFMPEG, [
    "-hide_banner", "-loglevel", "error", "-y",
    "-f", "rawvideo", "-pix_fmt", "rgb24", "-s", `${cv.w}x${cv.h}`, "-i", "pipe:0",
    "-vf", `scale=${W}:${H}:flags=area`, "-frames:v", "1",
    "-map_metadata", "-1", "-fflags", "+bitexact", "-flags", "+bitexact", "-q:v", "3", file,
  ], { input: cv.rgb(), stdio: ["pipe", "inherit", "inherit"], maxBuffer: 1 << 30 });
  if (res.status !== 0) {
    console.error(`generate-art: ffmpeg failed for ${name} (is ffmpeg on PATH?)`);
    process.exit(1);
  }
  written.push(file);
}
for (const f of written) console.log(f);
