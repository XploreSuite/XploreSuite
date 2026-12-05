import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { consoleDeps } from '../lite-console-admin';
import { findFirstVisibleLinkInLayout, visibleLayouts } from '@admin/lib/layout';
import { createPermissionCheckers } from '@admin/lib/permissions';
import type { Schema } from '@admin/types/schema';

// Lite's admin check against a real Stalwart's schema and accounts: XS_REAL_SCHEMA_DIR holds
// <who>-account.json (GET /api/account) and schema.json (GET /api/schema), taken from instance A
// (a plain account, rahul, and the admin). Skipped without it: the real schema is about 1 MB.

const dir = process.env.XS_REAL_SCHEMA_DIR;
const have = !!dir && existsSync(join(dir, 'schema.json'));
const read = (name: string) => JSON.parse(readFileSync(join(dir!, name), 'utf8'));

describe.skipIf(!have)('Lite admin check on a real Stalwart schema', () => {
  it.each([
    ['rahul', false],
    ['admin', true],
  ])('%s: admin %s', async (who, admin) => {
    const schema = read('schema.json') as Schema;
    const { permissions } = read(`${who}-account.json`) as { permissions: string[] };
    const c = createPermissionCheckers(permissions);
    const seen = visibleLayouts(schema, c.canGet, c.hasPermission).map((l) => `${l.name}: ${findFirstVisibleLinkInLayout(schema, l, c.canGet, c.hasPermission)}`);
    console.log(who, 'console shows', seen);
    expect((await consoleDeps()).wouldShowAdmin(schema, permissions)).toBe(admin);
  });
});
