// @vitest-environment node
import { afterEach, describe, expect, it } from 'vitest';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { readProductVersion } from '../../scripts/lite/lib.mjs';
import { XS_VERSION } from '@/components/xploresuite/xs-brand.generated';

// The lite bundle (xploresuite-app.json, lite-build.json, the build id) carries
// XploreSuite's version, not the base web app's VERSION file.

const roots: string[] = [];
afterEach(() => {
  for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true });
});

function checkout(files: Record<string, string>): string {
  const root = mkdtempSync(join(tmpdir(), 'xs-version-'));
  roots.push(root);
  for (const [name, content] of Object.entries(files)) {
    mkdirSync(join(root, name, '..'), { recursive: true });
    writeFileSync(join(root, name), content);
  }
  return root;
}

describe('readProductVersion', () => {
  it('reads the generated brand version first', () => {
    const root = checkout({
      'components/xploresuite/xs-brand.generated.ts': 'export const XS_NAME = "X";\nexport const XS_VERSION = "0.4.2";\n',
      VERSION: '1.22.1\n',
    });
    expect(readProductVersion(root)).toBe('0.4.2');
  });

  it('is the one this checkout ships', () => {
    expect(readProductVersion(process.cwd())).toBe(XS_VERSION);
  });

  it('falls back to VERSION, then 0.0.0, in a checkout without the brand file', () => {
    expect(readProductVersion(checkout({ VERSION: '2.0.0\n' }))).toBe('2.0.0');
    expect(readProductVersion(checkout({}))).toBe('0.0.0');
  });
});
