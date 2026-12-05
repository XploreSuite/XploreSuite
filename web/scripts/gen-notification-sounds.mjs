#!/usr/bin/env node
// SPDX-License-Identifier: AGPL-3.0-only
//
// Synthesise the four notification sounds the settings offer (lib/notification-sound.ts) and encode
// them to MP3 in public/notification/:
//
//   node scripts/gen-notification-sounds.mjs [outDir]
//
// Every sample is computed here (additive sine partials with exponential decay), so the sounds are
// XploreSuite's own work under the project's licence: no recording or sample library goes in.
// Encoding needs ffmpeg with libmp3lame on PATH (FFMPEG overrides the path). It reads 16-bit mono
// PCM on stdin and writes no metadata (-bitexact), so the same ffmpeg gives the same bytes. The
// output is committed; rerun only to change a sound.
import { spawnSync } from "node:child_process";
import { mkdirSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const OUT = resolve(process.argv[2] || join(here, "..", "public", "notification"));
const FFMPEG = process.env.FFMPEG || "ffmpeg";
const RATE = 44100;

// One struck note: partials [frequency multiple, level, decay-time factor], a short attack, an
// exponential decay with time constant tau (seconds); an optional upward glide at the start.
function note(buf, { at, freq, tau, level = 1, attack = 0.004, partials = [[1, 1, 1]], glideFrom, glideTime = 0 }) {
  const start = Math.round(at * RATE);
  for (let i = start; i < buf.length; i++) {
    const t = (i - start) / RATE;
    const env = (t < attack ? t / attack : 1) * Math.exp(-t / tau);
    if (env < 1e-5 && t > attack) break;
    // phase of a linear glide from glideFrom to freq over glideTime, then steady
    let phase;
    if (glideFrom && t < glideTime) phase = 2 * Math.PI * (glideFrom * t + ((freq - glideFrom) * t * t) / (2 * glideTime));
    else if (glideFrom) phase = 2 * Math.PI * ((glideFrom + freq) * glideTime / 2 + freq * (t - glideTime));
    else phase = 2 * Math.PI * freq * t;
    let s = 0;
    for (const [mult, amp, decay] of partials) s += amp * Math.exp(-t / (tau * decay) + t / tau) * Math.sin(phase * mult);
    buf[i] += level * env * s;
  }
}

const BELL = [[1, 1, 1], [2, 0.32, 0.6], [3, 0.1, 0.4]];
const MARIMBA = [[1, 1, 1], [4, 0.18, 0.25], [10, 0.04, 0.1]];
const SOFT = [[1, 1, 1], [2, 0.12, 0.8]];

const SOUNDS = {
  // Cheerful: a quick rising major arpeggio, bell-like.
  cheerful: {
    seconds: 1.1,
    notes: [
      { at: 0.0, freq: 1046.5, tau: 0.22, partials: BELL },
      { at: 0.085, freq: 1318.5, tau: 0.22, partials: BELL },
      { at: 0.17, freq: 1568.0, tau: 0.24, partials: BELL },
      { at: 0.255, freq: 2093.0, tau: 0.35, level: 0.8, partials: BELL },
    ],
  },
  // Involved (the default): two marimba-like notes a fifth apart, warm and short.
  involved: {
    seconds: 1.0,
    notes: [
      { at: 0.0, freq: 784.0, tau: 0.28, partials: MARIMBA },
      { at: 0.13, freq: 1174.7, tau: 0.38, partials: MARIMBA },
    ],
  },
  // Swift: a short upward flick that lands on a light pluck.
  swift: {
    seconds: 0.6,
    notes: [
      { at: 0.0, freq: 1760, glideFrom: 880, glideTime: 0.07, tau: 0.05, level: 0.55, attack: 0.006 },
      { at: 0.07, freq: 1760, tau: 0.14, partials: BELL },
      { at: 0.07, freq: 2637, tau: 0.09, level: 0.25 },
    ],
  },
  // Relax: two soft, slow notes falling a fourth, with a long fade.
  relax: {
    seconds: 2.0,
    notes: [
      { at: 0.0, freq: 987.8, tau: 0.55, attack: 0.03, partials: SOFT },
      { at: 0.32, freq: 740.0, tau: 0.75, attack: 0.04, partials: SOFT },
      { at: 0.32, freq: 1479.98, tau: 0.4, attack: 0.04, level: 0.12 },
    ],
  },
};

function render({ seconds, notes }) {
  const buf = new Float64Array(Math.round(seconds * RATE));
  for (const n of notes) note(buf, n);
  // peak at -3 dBFS, a 15 ms fade at the end so it never stops on a click
  let peak = 0;
  for (const v of buf) peak = Math.max(peak, Math.abs(v));
  const gain = 0.708 / peak;
  const fade = Math.round(0.015 * RATE);
  const pcm = Buffer.alloc(buf.length * 2);
  for (let i = 0; i < buf.length; i++) {
    const tail = buf.length - i < fade ? (buf.length - i) / fade : 1;
    pcm.writeInt16LE(Math.round(Math.max(-1, Math.min(1, buf[i] * gain * tail)) * 32767), i * 2);
  }
  return pcm;
}

mkdirSync(OUT, { recursive: true });
for (const [name, spec] of Object.entries(SOUNDS)) {
  const file = join(OUT, `${name}.mp3`);
  const r = spawnSync(FFMPEG, [
    "-hide_banner", "-loglevel", "error", "-y",
    "-f", "s16le", "-ar", String(RATE), "-ac", "1", "-i", "pipe:0",
    "-map_metadata", "-1", "-fflags", "+bitexact", "-flags:a", "+bitexact",
    "-codec:a", "libmp3lame", "-q:a", "4", file,
  ], { input: render(spec), stdio: ["pipe", "inherit", "inherit"] });
  if (r.status !== 0) {
    console.error(`gen-notification-sounds: ffmpeg failed for ${name} (is ffmpeg with libmp3lame on PATH?)`);
    process.exit(1);
  }
  console.log(file);
}
