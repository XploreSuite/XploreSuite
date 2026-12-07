// SPDX-License-Identifier: AGPL-3.0-only
//
// Builds app/(sandbox)/plugin-kit-library.generated.css: the part of the component library's
// stylesheets that the plugin UI kit renders, for every plugin iframe (app/(sandbox)/plugin-kit.css
// imports it). The whole library is ~90 KB; a frame needs the few classes the kit draws.
//
//   node scripts/build-plugin-kit-library-css.mjs           write the file
//   node scripts/build-plugin-kit-library-css.mjs --check   exit 1 when the file is stale
//
// Which classes: every xs- class named in the kit's sources and in the library components the kit
// renders (KIT_SOURCES). Which rules: from LIBRARY_CSS, each selector of a rule is kept when it names
// at least one of those classes and every other xs- class it names (outside :is/:where/:not) is one
// of them too, so .xs-btn[data-variant="danger"]:hover:not(:disabled) comes along and
// .xs-scope .xs-btn does not. @media, @supports and @layer blocks keep their kept rules; @keyframes
// are kept when a kept rule animates with them. lib/__tests__/plugin-ui-kit.test.tsx regenerates in
// memory and fails when the committed file differs.

import postcss from 'postcss';
import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

/** What the kit renders: its own components and the library components it uses as they are. */
export const KIT_SOURCES = [
  'lib/plugin-sandbox/ui-kit/components.tsx',
  'lib/plugin-sandbox/ui-kit/dialog-buttons.tsx',
  'components/ui/button.tsx',
  'components/ui/input.tsx',
  'components/ui/switch.tsx',
  // FileIcon draws the Files app's type icons (getFileIconByName): .xs-ic and the .xs-ftype-* colours.
  'components/files/file-icons.tsx',
];

/** Where the rules come from, in cascade order. */
export const LIBRARY_CSS = [
  'components/ui/styles/base.css',
  'components/ui/styles/actions.css',
  'components/ui/styles/inputs.css',
  'components/ui/styles/data.css',
  'components/ui/styles/reader.css',
  'components/settings/settings.css',
];

export const OUTPUT = 'app/(sandbox)/plugin-kit-library.generated.css';

const CLASS = /\.(xs-[a-z0-9]+(?:-[a-z0-9]+)*)(?![a-z0-9-])/g;

/** The xs- classes the kit's sources name. */
export function kitClasses(base = root) {
  const found = new Set();
  for (const file of KIT_SOURCES) {
    const source = readFileSync(path.join(base, file), 'utf8');
    for (const m of source.matchAll(/\bxs-[a-z0-9]+(?:-[a-z0-9]+)*/g)) found.add(m[0]);
  }
  return found;
}

/** The selector without what sits inside :is(), :where() and :not() (nested brackets included). */
function outsidePseudoLists(selector) {
  let out = '';
  for (let i = 0; i < selector.length; i++) {
    const m = /^:(is|where|not)\(/.exec(selector.slice(i));
    if (!m) { out += selector[i]; continue; }
    let depth = 0;
    let j = i + m[0].length - 1;
    for (; j < selector.length; j++) {
      if (selector[j] === '(') depth++;
      else if (selector[j] === ')' && --depth === 0) break;
    }
    out += ':x()';
    i = j;
  }
  return out;
}

function keepSelector(selector, wanted) {
  const all = [...selector.matchAll(CLASS)].map((m) => m[1]);
  if (!all.some((c) => wanted.has(c))) return false;
  return [...outsidePseudoLists(selector).matchAll(CLASS)].every((m) => wanted.has(m[1]));
}

/** The generated stylesheet, as a string. */
export function buildKitLibraryCss(base = root) {
  const wanted = kitClasses(base);
  const out = postcss.root();
  const animations = new Set();
  const keyframes = [];

  // Returns a filtered copy of a container's children (rules and at-rules), or null if empty.
  function filter(node) {
    if (node.type === 'rule') {
      const selectors = node.selectors.filter((s) => keepSelector(s, wanted));
      if (selectors.length === 0) return null;
      const copy = node.clone({ selectors });
      copy.walkDecls(/^(animation|animation-name)$/, (decl) => {
        for (const word of decl.value.split(/[\s,]+/)) if (/^[a-z][a-z0-9-]*$/i.test(word)) animations.add(word);
      });
      return copy;
    }
    if (node.type === 'atrule') {
      if (/keyframes$/.test(node.name)) { keyframes.push(node); return null; }
      if (!node.nodes) return null; // @import and the like
      const kept = node.nodes.map(filter).filter(Boolean);
      if (kept.length === 0) return null;
      const copy = node.clone({ nodes: [] });
      copy.append(kept);
      return copy;
    }
    return null; // comments and stray declarations
  }

  for (const file of LIBRARY_CSS) {
    const css = postcss.parse(readFileSync(path.join(base, file), 'utf8'), { from: file });
    const kept = css.nodes.map(filter).filter(Boolean);
    if (kept.length === 0) continue;
    out.append(postcss.comment({ text: `from ${file}` }));
    out.append(kept);
  }
  const used = keyframes.filter((k) => animations.has(k.params.trim()));
  if (used.length) {
    out.append(postcss.comment({ text: 'keyframes the kept rules animate with' }));
    for (const k of used) out.append(k.clone());
  }
  // Kept nodes keep their source formatting; each top-level one starts on its own line.
  for (const node of out.nodes) node.raws.before = '\n';

  const header = [
    '/* SPDX-License-Identifier: AGPL-3.0-only',
    ' * GENERATED by web/scripts/build-plugin-kit-library-css.mjs, do not edit. Regenerate with',
    ' *   node scripts/build-plugin-kit-library-css.mjs',
    ' * The component library rules for the classes the plugin UI kit renders:',
    ` *   ${[...wanted].sort().join(' ')}`,
    ' * (lib/__tests__/plugin-ui-kit.test.tsx fails when this file is stale.) */',
  ].join('\n');
  return `${header}\n${out.toString().trim()}\n`;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const css = buildKitLibraryCss();
  const target = path.join(root, OUTPUT);
  if (process.argv.includes('--check')) {
    let current = '';
    try { current = readFileSync(target, 'utf8'); } catch { /* missing counts as stale */ }
    if (current !== css) {
      console.error(`${OUTPUT} is stale: run node scripts/build-plugin-kit-library-css.mjs`);
      process.exit(1);
    }
    console.log(`${OUTPUT} is up to date (${css.length} bytes)`);
  } else {
    writeFileSync(target, css);
    console.log(`wrote ${OUTPUT} (${css.length} bytes)`);
  }
}
