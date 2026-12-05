// SPDX-License-Identifier: AGPL-3.0-only
// Tracked follow-up (decided 2026-12-05): the browser-side migration from the upstream names
// (lib/legacy-names.ts, lib/storage-rename.ts, lib/idb-rename.ts, the legacy caches in
// public/sw.js and the tests that cover them) is kept until XploreSuite 1.0 and removed then.
// It only helps browsers that ran builds from before the rename. This test fails from 1.0.0
// on, so the removal cannot be forgotten: remove that code, then this file.
import { describe, expect, it } from 'vitest';
import { XS_VERSION } from '@/components/xploresuite/xs-brand.generated';

describe('legacy browser-name migration (follow-up)', () => {
  it('is removed by XploreSuite 1.0', () => {
    const major = Number(XS_VERSION.split('.')[0]);
    expect(Number.isInteger(major), `XS_VERSION ${XS_VERSION}`).toBe(true);
    expect(
      major,
      'XploreSuite reached 1.0: remove lib/legacy-names.ts, lib/storage-rename.ts, lib/idb-rename.ts, ' +
        "public/sw.js's legacy caches and their tests, then this file",
    ).toBeLessThan(1);
  });
});
