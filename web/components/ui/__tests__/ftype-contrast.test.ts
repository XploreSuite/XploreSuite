/**
 * The file-type colours a file icon is drawn in (styles/reader.css .xs-ftype-*) keep 3:1 against the
 * grounds a file row sits on (WCAG 1.4.11, non-text contrast), in every theme, light and dark. The
 * values are read from the stylesheets themselves: each rule's var() and color-mix() are resolved
 * against the theme's tokens (tokens.generated.css), so a token or rule change is checked too.
 */
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const STYLES = path.resolve(__dirname, '../styles');
const tokensCss = readFileSync(path.join(STYLES, 'tokens.generated.css'), 'utf8');
const readerCss = readFileSync(path.join(STYLES, 'reader.css'), 'utf8');

const THEMES = ['calm-indigo', 'crisp-grid', 'friendly-rounded', 'bold-navy', 'paper-ink'] as const;
const MODES = ['light', 'dark'] as const;
/** Where a file row can sit: the list, the side column, the selected and the hovered row. */
const GROUNDS = ['surface', 'surface2', 'sel', 'hover'] as const;
const KINDS = ['image', 'video', 'audio', 'pdf', 'sheet', 'slides', 'doc', 'text', 'archive', 'other'] as const;
/** Colours that are data in only some themes (the app tile colours); elsewhere the icon takes the text colour. */
const MAY_BE_UNSET = new Set(['image', 'video', 'audio']);

type Rgb = [number, number, number];

/** A theme's colour tokens in one mode: the theme block, then the mode block over it. */
function tokens(theme: string, mode: string): Map<string, string> {
  const out = new Map<string, string>();
  const take = (body: string) => {
    for (const m of body.matchAll(/(--[a-z0-9-]+):\s*([^;]+);/g)) out.set(m[1], m[2].trim());
  };
  const esc = theme.replace(/-/g, '\\-');
  for (const m of tokensCss.matchAll(new RegExp(`\\.xs-scope\\[data-xs-theme="${esc}"\\] \\{([^}]*)\\}`, 'g'))) take(m[1]);
  const modeBlock = mode === 'dark'
    ? new RegExp(`\\.xs-scope\\[data-xs-theme="${esc}"\\]\\[data-xs-mode="dark"\\] \\{([^}]*)\\}`)
    : new RegExp(`\\.xs-scope\\[data-xs-theme="${esc}"\\], [^{]*\\{([^}]*)\\}`);
  const block = tokensCss.match(modeBlock);
  if (!block) throw new Error(`no ${mode} block for ${theme}`);
  take(block[1]);
  return out;
}

function hex(value: string): Rgb {
  const h = value.replace('#', '');
  return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16)) as Rgb;
}

/** Split a function's arguments at top-level commas. */
function args(inner: string): string[] {
  const out: string[] = [];
  let depth = 0;
  let cur = '';
  for (const ch of inner) {
    if (ch === '(') depth++;
    if (ch === ')') depth--;
    if (ch === ',' && depth === 0) { out.push(cur.trim()); cur = ''; } else cur += ch;
  }
  out.push(cur.trim());
  return out;
}

/** Resolve a colour value (hex, var() with fallback, color-mix in srgb); null when it ends unset. */
function resolve(value: string, vars: Map<string, string>): Rgb | null {
  const v = value.trim();
  if (/^#[0-9a-f]{6}$/i.test(v)) return hex(v);
  if (v === 'initial') return null;
  const fn = v.match(/^([a-z-]+)\((.*)\)$/);
  if (!fn) throw new Error(`can't resolve ${v}`);
  const [name, rest] = [fn[1], args(fn[2])];
  if (name === 'var') {
    const own = vars.get(rest[0]);
    const got = own !== undefined ? resolve(own, vars) : null;
    if (got) return got;
    return rest.length > 1 ? resolve(rest.slice(1).join(','), vars) : null;
  }
  if (name === 'color-mix') {
    expect(rest[0]).toBe('in srgb');
    const part = (s: string): [Rgb | null, number | null] => {
      const m = s.match(/^(.*?)(?:\s+(\d+(?:\.\d+)?)%)?$/)!;
      return [resolve(m[1], vars), m[2] !== undefined ? Number(m[2]) / 100 : null];
    };
    const [a, pa] = part(rest[1]);
    const [b, pb] = part(rest[2]);
    if (!a || !b) return null;
    const wa = pa ?? (pb !== null ? 1 - pb : 0.5);
    return a.map((x, i) => Math.round(x * wa + b[i] * (1 - wa))) as Rgb;
  }
  throw new Error(`unknown function ${name}`);
}

function luminance([r, g, b]: Rgb): number {
  const ch = (c: number) => { const s = c / 255; return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4; };
  return 0.2126 * ch(r) + 0.7152 * ch(g) + 0.0722 * ch(b);
}

function contrast(a: Rgb, b: Rgb): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

function ftypeRule(kind: string): string {
  const m = readerCss.match(new RegExp(`\\.xs-ftype-${kind} \\{ color: (.*); \\}`));
  if (!m) throw new Error(`no .xs-ftype-${kind} rule`);
  return m[1];
}

describe('file-type icon colours', () => {
  it('has a rule for every kind the Files table uses, text and slides included', () => {
    for (const kind of KINDS) expect(() => ftypeRule(kind), kind).not.toThrow();
  });

  for (const theme of THEMES) {
    for (const mode of MODES) {
      it(`keep 3:1 on the row grounds in ${theme} ${mode}`, () => {
        const vars = tokens(theme, mode);
        const text = resolve('var(--xs-c-text)', vars)!;
        const failures: string[] = [];
        for (const kind of KINDS) {
          const colour = resolve(ftypeRule(kind), vars) ?? (MAY_BE_UNSET.has(kind) ? text : null);
          expect(colour, `${kind} resolves in ${theme} ${mode}`).not.toBeNull();
          for (const ground of GROUNDS) {
            const ratio = contrast(colour!, resolve(`var(--xs-c-${ground})`, vars)!);
            if (ratio < 3) failures.push(`${kind} on ${ground}: ${ratio.toFixed(2)}`);
          }
        }
        expect(failures).toEqual([]);
      });

      it(`tells text and slides apart from documents and PDFs in ${theme} ${mode}`, () => {
        const vars = tokens(theme, mode);
        const of = (kind: string) => resolve(ftypeRule(kind), vars)!.join(',');
        expect(of('text')).not.toBe(of('doc'));
        expect(of('slides')).not.toBe(of('doc'));
        expect(of('slides')).not.toBe(of('text'));
        expect(of('slides')).not.toBe(of('pdf'));
      });
    }
  }
});
