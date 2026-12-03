// SPDX-License-Identifier: AGPL-3.0-only
// @vitest-environment node
//
// The generated admin catalog (web/locales/en/admin.json, from
// tools/brand_targets/_admin_messages.py): every message is valid ICU, plurals
// pick the right branch, the product name is ours, and every key the admin
// source asks for is in it (found with the TypeScript parser, independently of
// the generator's own scan).
import fs from 'fs';
import path from 'path';
import ts from 'typescript';
import { describe, expect, it, vi } from 'vitest';
import { createTranslator, type IntlError } from 'next-intl';
import catalog from '@/locales/en/admin.json';

// The real next-intl (vitest.setup.ts mocks it for the web app's tests).
vi.unmock('next-intl');

type Messages = Record<string, unknown>;

const webDir = path.resolve(__dirname, '../../..');
const adminDir = path.join(webDir, 'admin');
const upstream = JSON.parse(fs.readFileSync(path.join(adminDir, 'i18n/en.json'), 'utf-8')) as Messages;

function leaves(obj: Messages, prefix = ''): [string, string][] {
  return Object.entries(obj).flatMap(([k, v]) =>
    v && typeof v === 'object' ? leaves(v as Messages, `${prefix}${k}.`) : [[`${prefix}${k}`, v as string]],
  );
}

function get(obj: Messages, key: string): unknown {
  return key.split('.').reduce<unknown>((o, p) => (o && typeof o === 'object' ? (o as Messages)[p] : undefined), obj);
}

function format(key: string, values: Record<string, unknown> = {}): { out: string; errors: IntlError[] } {
  const errors: IntlError[] = [];
  const t = createTranslator({ locale: 'en', messages: { admin: catalog }, namespace: 'admin', onError: (e) => errors.push(e) });
  return { out: t(key as never, values as never) as string, errors };
}

/** Every argument an ICU message names, with a value that suits it. */
function sampleValues(message: string): Record<string, unknown> {
  const values: Record<string, unknown> = {};
  for (const m of message.matchAll(/\{\s*([A-Za-z_$][\w$]*)\s*([,}])/g)) values[m[1]] = 'x';
  for (const m of message.matchAll(/\{\s*([A-Za-z_$][\w$]*)\s*,\s*(plural|selectordinal)/g)) values[m[1]] = 2;
  return values;
}

describe('admin catalog', () => {
  const all = leaves(catalog as Messages);

  it('holds every upstream message (plural groups folded into one key)', () => {
    const keys = new Set(all.map(([k]) => k));
    const missing = leaves(upstream)
      .map(([k]) => k.replace(/_(zero|one|two|few|many|other)$/, ''))
      .filter((k) => !keys.has(k));
    expect(missing).toEqual([]);
    expect(all.length).toBeGreaterThan(600);
  });

  it('every message is valid ICU and formats without errors', () => {
    const broken = all.flatMap(([key, message]) => {
      const { out, errors } = format(key, sampleValues(message));
      return errors.length > 0 || out === `admin.${key}` ? [`${key}: ${errors.map((e) => e.message).join('; ')}`] : [];
    });
    expect(broken).toEqual([]);
  });

  it('a plain message prints as upstream wrote it, placeholders filled', () => {
    // upstream: "Executing {{label}}..."
    expect(format('actions.executing', { label: 'Purge' }).out).toBe('Executing Purge...');
  });

  it('plural messages pick the branch for 0, 1 and many', () => {
    expect(format('list.bulkSuccessDelete', { count: 1 }).out).toBe('1 item deleted successfully.');
    expect(format('list.bulkSuccessDelete', { count: 0 }).out).toBe('0 items deleted successfully.');
    expect(format('list.bulkSuccessDelete', { count: 12 }).out).toBe('12 items deleted successfully.');
    expect(format('form.minItems', { count: 1 }).out).toBe('Add at least one entry.');
    expect(format('form.minItems', { count: 3 }).out).toBe('Add at least 3 entries.');
  });

  it('literal apostrophes survive ICU quoting', () => {
    const apostrophes = all.filter(([, m]) => m.includes("'"));
    for (const [key, message] of apostrophes) {
      const { out } = format(key, sampleValues(message));
      // Every apostrophe-word upstream had is still there, once.
      const original = String(get(upstream, key) ?? get(upstream, `${key}_other`) ?? '');
      for (const word of original.match(/\w+'\w+/g) ?? []) expect(out, key).toContain(word);
    }
  });

  it('says XploreSuite, not the upstream product name', () => {
    const named = all.filter(([, m]) => /\bStalwart\b(?![_A-Z])/.test(m));
    expect(named).toEqual([]);
    expect(get(catalog as Messages, 'bootstrap.welcome')).toBe('Welcome to XploreSuite');
  });
});

// --- every key the admin source uses ---

interface Call {
  where: string;
  key: string | null;
}

function sourceFiles(dir: string): string[] {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const full = path.join(dir, e.name);
    if (e.isDirectory()) return e.name === '__tests__' || e.name === 'node_modules' || e.name === 'i18n' ? [] : sourceFiles(full);
    return /\.tsx?$/.test(e.name) && !/\.(test|spec)\.tsx?$/.test(e.name) && !e.name.endsWith('.d.ts') ? [full] : [];
  });
}

/** t(...), ctx.t(...) and i18n.t(...) calls, with their key when it is a literal. */
function callsIn(file: string): Call[] {
  const text = fs.readFileSync(file, 'utf-8');
  const src = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true, file.endsWith('x') ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
  const calls: Call[] = [];
  const visit = (node: ts.Node) => {
    if (ts.isCallExpression(node)) {
      const callee = node.expression;
      const isT =
        (ts.isIdentifier(callee) && callee.text === 't') ||
        (ts.isPropertyAccessExpression(callee) && callee.name.text === 't');
      if (isT) {
        const arg = node.arguments[0];
        const where = `${path.relative(webDir, file)}:${src.getLineAndCharacterOfPosition(node.getStart()).line + 1}`;
        calls.push({ where, key: arg && ts.isStringLiteralLike(arg) ? arg.text : null });
      }
    }
    ts.forEachChild(node, visit);
  };
  visit(src);
  return calls;
}

describe('admin source keys', () => {
  const calls = sourceFiles(adminDir).flatMap(callsIn);

  it('finds the calls', () => {
    expect(calls.length).toBeGreaterThan(600);
  });

  it('every key is a literal (so the catalog can hold it)', () => {
    expect(calls.filter((c) => c.key === null).map((c) => c.where)).toEqual([]);
  });

  it('every key used exists in the catalog (k_one/k_other as the plural message k)', () => {
    const missing = calls.filter((c) => {
      if (c.key === null) return false;
      if (typeof get(catalog as Messages, c.key) === 'string') return false;
      const base = c.key.replace(/_(zero|one|two|few|many|other)$/, '');
      return typeof get(catalog as Messages, base) !== 'string';
    });
    expect(missing.map((c) => `${c.where} ${c.key}`)).toEqual([]);
  });

  it('nothing in the admin source imports i18next any more', () => {
    const offenders = sourceFiles(adminDir).filter((f) => /from ['"](react-)?i18next['"]/.test(fs.readFileSync(f, 'utf-8')));
    expect(offenders.map((f) => path.relative(webDir, f))).toEqual([]);
  });
});
