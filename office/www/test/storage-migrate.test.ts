// SPDX-License-Identifier: AGPL-3.0-only
// XploreSuite: what earlier builds kept in the browser (localStorage keys, IndexedDB databases under the upstream names) is
// moved to the names used now, without losing or overwriting anything, also when a move is interrupted, two tabs start
// together, or an older tab keeps the old database open.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  BATCH, NAME_PREFIX, SETTINGS_PREFIX, fingerprint, migrateDatabases, migrateLegacyStorage, migrateLocalStorage, newDatabaseOf, newKeyOf,
  type MigrationEnv,
} from '../storage-migrate.js';
import { FakeIndexedDB, FakeKeyRange, FakeLocks, FakeStorage } from './fake-indexeddb.js';

// The names of earlier builds (tests only: the shipped page holds none of them).
const OLD = ['ibis', 'office'].join('');
const OLD_SETTINGS = ['ibis', 'Office'].join('') + '.';
const old = (rest: string): string => `${OLD}-${rest}`;

function env(idb: FakeIndexedDB, storage: FakeStorage | null, warnings: string[], locks: FakeLocks | null = null): MigrationEnv {
  return {
    localStorage: storage as unknown as Storage,
    indexedDB: idb as unknown as IDBFactory,
    keyRange: FakeKeyRange as unknown as MigrationEnv['keyRange'],
    locks,
    warn: (m) => void warnings.push(m),
  };
}

/** A fonts database as main.ts makes it: 'chunks' (key [file, n]) and 'fonts' (key file), `n` fonts of `chunks` chunks each. */
function seedFonts(idb: FakeIndexedDB, name: string, fonts: number, chunks: number): void {
  const chunkRecs: [unknown, unknown][] = [];
  const fontRecs: [unknown, unknown][] = [];
  for (let f = 0; f < fonts; f++) {
    for (let n = 0; n < chunks; n++) {
      chunkRecs.push([[`font${f}.ttf`, n], new Uint8Array([f, n, 7])]);
    }
    fontRecs.push([`font${f}.ttf`, { size: chunks * 3, chunks }]);
  }
  idb.seed(name, 1, { chunks: { records: chunkRecs as never }, fonts: { records: fontRecs as never } });
}

test('the fingerprints stand for the old prefixes, and nothing else of the same length', () => {
  assert.equal(newKeyOf(OLD_SETTINGS + 'app.language'), SETTINGS_PREFIX + 'app.language');
  assert.equal(newKeyOf(old('lang')), NAME_PREFIX + 'lang');
  assert.equal(newDatabaseOf(old('fonts')), NAME_PREFIX + 'fonts');
  assert.equal(newDatabaseOf(old('settings')), NAME_PREFIX + 'settings');
  assert.equal(newDatabaseOf(old('subsets')), NAME_PREFIX + 'subsets');
  assert.equal(newDatabaseOf(old('playground')), NAME_PREFIX + 'playground');
  // Only the page's own names move.
  assert.equal(newKeyOf(old('other')), null);
  assert.equal(newDatabaseOf(old('other')), null);
  assert.equal(newDatabaseOf(old('lang')), null, 'a localStorage name is not a database');
  assert.equal(newKeyOf(old('fonts')), null, 'a database name is not a localStorage key');
  assert.equal(newKeyOf(OLD_SETTINGS), null, 'the prefix alone is no setting');
  // Same length, other letters (the new names, the web app's keys, case).
  for (const key of [SETTINGS_PREFIX + 'xx.app.language', NAME_PREFIX + 'xlang', 'xs-theme', 'xs-style', OLD.toUpperCase() + '-lang', OLD + '_lang', 'abcdefghijk.app']) {
    assert.equal(newKeyOf(key), null, key);
    assert.equal(newDatabaseOf(key), null, key);
  }
  assert.ok(JSON.stringify(fingerprint(OLD + "-")) !== JSON.stringify(fingerprint(OLD_SETTINGS)));
  // The new names hold no upstream name.
  for (const name of [SETTINGS_PREFIX, NAME_PREFIX]) {
    assert.ok(!name.toLowerCase().includes('ibis'), name);
  }
});

test('localStorage: old keys move, a newer value is kept, other keys are not touched', () => {
  const s = new FakeStorage();
  s.setItem(OLD_SETTINGS + 'app.language', 'en');
  s.setItem(OLD_SETTINGS + 'dialog.host-file.width', '640');
  s.setItem(SETTINGS_PREFIX + 'dialog.host-file.width', '800');
  s.setItem(old('lang'), 'ja');
  s.setItem(old('unknown'), 'x');
  s.setItem('xs-theme', 'dark');
  const warnings: string[] = [];
  assert.equal(migrateLocalStorage(s as unknown as Storage, (m) => void warnings.push(m)), 3);
  assert.equal(s.getItem(SETTINGS_PREFIX + 'app.language'), 'en');
  assert.equal(s.getItem(SETTINGS_PREFIX + 'dialog.host-file.width'), '800', 'the newer value stays');
  assert.equal(s.getItem(NAME_PREFIX + 'lang'), 'ja');
  assert.equal(s.getItem(OLD_SETTINGS + 'app.language'), null);
  assert.equal(s.getItem(OLD_SETTINGS + 'dialog.host-file.width'), null);
  assert.equal(s.getItem(old('lang')), null);
  assert.equal(s.getItem(old('unknown')), 'x', 'not one of the page\'s keys');
  assert.equal(s.getItem('xs-theme'), 'dark');
  assert.deepEqual(warnings, []);
  // A second start finds nothing to move.
  assert.equal(migrateLocalStorage(s as unknown as Storage, () => undefined), 0);
});

test('localStorage: a full storage keeps the old key, moved at a later start', () => {
  const s = new FakeStorage();
  s.setItem(OLD_SETTINGS + 'app.language', 'en');
  s.full = true;
  const warnings: string[] = [];
  assert.equal(migrateLocalStorage(s as unknown as Storage, (m) => void warnings.push(m)), 0);
  assert.equal(s.getItem(OLD_SETTINGS + 'app.language'), 'en', 'nothing lost');
  assert.equal(warnings.length, 1);
  assert.ok(!warnings[0].toLowerCase().includes('ibis'), 'the warning names the new key only');
  s.full = false;
  assert.equal(migrateLocalStorage(s as unknown as Storage, () => undefined), 1);
  assert.equal(s.getItem(SETTINGS_PREFIX + 'app.language'), 'en');
});

test('IndexedDB: the databases move with their version, stores and every record, in batches; the old ones are deleted', async () => {
  const idb = new FakeIndexedDB();
  seedFonts(idb, old('fonts'), 3, BATCH + 5);
  idb.seed(old('settings'), 1, { files: { records: [['cmyk-profile', { name: 'p.icc', bytes: new Uint8Array([1, 2, 3]) }]] } });
  idb.seed(old('subsets'), 1, { blocks: { records: [] } });
  idb.seed('someone-else', 1, { s: { records: [['k', 1]] } });
  const warnings: string[] = [];
  const result = await migrateLegacyStorage(env(idb, new FakeStorage(), warnings));
  assert.deepEqual(warnings, []);
  assert.deepEqual(result.databases.sort(), [NAME_PREFIX + 'fonts', NAME_PREFIX + 'settings', NAME_PREFIX + 'subsets']);
  assert.deepEqual([...idb.dbs.keys()].sort(), ['someone-else', NAME_PREFIX + 'fonts', NAME_PREFIX + 'settings', NAME_PREFIX + 'subsets']);
  assert.equal(idb.dbs.get(NAME_PREFIX + 'fonts')!.version, 1);
  assert.equal(idb.records(NAME_PREFIX + 'fonts', 'chunks').length, 3 * (BATCH + 5));
  assert.deepEqual(idb.records(NAME_PREFIX + 'fonts', 'fonts').map((r) => r.key), ['font0.ttf', 'font1.ttf', 'font2.ttf']);
  const chunk = idb.records(NAME_PREFIX + 'fonts', 'chunks').find((r) => JSON.stringify(r.key) === JSON.stringify(['font2.ttf', BATCH + 4]));
  assert.deepEqual(chunk?.value, new Uint8Array([2, BATCH + 4, 7]));
  assert.deepEqual(idb.records(NAME_PREFIX + 'settings', 'files')[0].value, { name: 'p.icc', bytes: new Uint8Array([1, 2, 3]) });
  assert.deepEqual([...idb.dbs.get(NAME_PREFIX + 'subsets')!.stores.keys()], ['blocks'], 'an empty store is made too');
  // A second start: nothing left to move.
  assert.deepEqual((await migrateLegacyStorage(env(idb, null, warnings))).databases, []);
});

test('IndexedDB: a record already under the new name is never overwritten', async () => {
  const idb = new FakeIndexedDB();
  idb.seed(old('settings'), 1, { files: { records: [['cmyk-profile', { name: 'old.icc' }], ['other', 1]] } });
  idb.seed(NAME_PREFIX + 'settings', 1, { files: { records: [['cmyk-profile', { name: 'new.icc' }]] } });
  const warnings: string[] = [];
  await migrateLegacyStorage(env(idb, null, warnings));
  assert.deepEqual(warnings, []);
  assert.deepEqual(idb.records(NAME_PREFIX + 'settings', 'files'), [{ key: 'cmyk-profile', value: { name: 'new.icc' } }, { key: 'other', value: 1 }]);
  assert.ok(!idb.dbs.has(old('settings')));
});

test('IndexedDB: a move that stops half way keeps the old database; the next start completes it with no duplicate', async () => {
  const idb = new FakeIndexedDB();
  seedFonts(idb, old('fonts'), 2, BATCH + 3);
  idb.failAfterAdds = BATCH + 2;
  const warnings: string[] = [];
  const first = await migrateLegacyStorage(env(idb, null, warnings));
  assert.deepEqual(first.databases, []);
  assert.equal(warnings.length, 1, warnings.join('\n'));
  assert.ok(idb.dbs.has(old('fonts')), 'the old copy is kept');
  assert.equal(idb.records(old('fonts'), 'chunks').length, 2 * (BATCH + 3), 'and complete');
  const partial = idb.records(NAME_PREFIX + 'fonts', 'chunks').length;
  assert.ok(partial > 0 && partial < 2 * (BATCH + 3), `partial copy: ${partial}`);
  assert.equal(idb.records(NAME_PREFIX + 'fonts', 'fonts').length, 0, 'no font is listed before its chunks are all there');
  idb.failAfterAdds = null;
  const second = await migrateLegacyStorage(env(idb, null, warnings));
  assert.deepEqual(second.databases, [NAME_PREFIX + 'fonts']);
  assert.equal(idb.records(NAME_PREFIX + 'fonts', 'chunks').length, 2 * (BATCH + 3));
  assert.equal(idb.records(NAME_PREFIX + 'fonts', 'fonts').length, 2);
  assert.ok(!idb.dbs.has(old('fonts')));
});

test('IndexedDB: two tabs starting together take turns; everything moves once', async () => {
  const idb = new FakeIndexedDB();
  seedFonts(idb, old('fonts'), 2, BATCH * 2);
  idb.seed(old('playground'), 1, { files: { records: [['picked', { name: 'a.docx' }]] } });
  const locks = new FakeLocks();
  const warnings: string[] = [];
  const [a, b] = await Promise.all([migrateLegacyStorage(env(idb, null, warnings, locks)), migrateLegacyStorage(env(idb, null, warnings, locks))]);
  assert.deepEqual(warnings, []);
  assert.deepEqual([...a.databases, ...b.databases].sort(), [NAME_PREFIX + 'fonts', NAME_PREFIX + 'playground']);
  assert.equal(idb.records(NAME_PREFIX + 'fonts', 'chunks').length, 2 * BATCH * 2);
  assert.equal(idb.records(NAME_PREFIX + 'playground', 'files').length, 1);
  assert.deepEqual([...idb.dbs.keys()].sort(), [NAME_PREFIX + 'fonts', NAME_PREFIX + 'playground']);
});

test('IndexedDB: an older tab holding the old database open delays its deletion, not the move', async () => {
  const idb = new FakeIndexedDB();
  idb.seed(old('settings'), 1, { files: { records: [['cmyk-profile', { name: 'p.icc' }]] } });
  const held = await new Promise<{ close(): void }>((resolve) => {
    const req = idb.open(old('settings'));
    req.onsuccess = () => resolve(req.result);
  });
  const result = await migrateLegacyStorage(env(idb, null, []));
  assert.deepEqual(result.databases, [NAME_PREFIX + 'settings']);
  assert.equal(idb.records(NAME_PREFIX + 'settings', 'files').length, 1);
  assert.ok(idb.dbs.has(old('settings')), 'still there while the other tab has it open');
  held.close();
  await new Promise((resolve) => setTimeout(resolve, 5));
  assert.ok(!idb.dbs.has(old('settings')), 'deleted once it is closed');
});

test('IndexedDB: a new database at a later version keeps the old one, with a warning', async () => {
  const idb = new FakeIndexedDB();
  idb.seed(old('settings'), 1, { files: { records: [['cmyk-profile', 1]] } });
  idb.seed(NAME_PREFIX + 'settings', 2, { files: { records: [] } });
  const warnings: string[] = [];
  const result = await migrateLegacyStorage(env(idb, null, warnings));
  assert.deepEqual(result.databases, []);
  assert.equal(warnings.length, 1);
  assert.ok(idb.dbs.has(old('settings')), 'nothing is lost');
});

test('no databases(), no IndexedDB, no localStorage: nothing to do, nothing thrown', async () => {
  const idb = new FakeIndexedDB();
  idb.noDatabases = true;
  idb.seed(old('fonts'), 1, { chunks: { records: [] }, fonts: { records: [] } });
  assert.deepEqual(await migrateDatabases(idb as unknown as IDBFactory, FakeKeyRange as never, () => undefined), []);
  assert.deepEqual(await migrateLegacyStorage({ warn: () => undefined }), { keys: 0, databases: [] });
  // A broken factory: the promise still resolves.
  const broken = { databases: () => Promise.reject(new Error('denied')) } as unknown as IDBFactory;
  const warnings: string[] = [];
  assert.deepEqual(await migrateLegacyStorage({ indexedDB: broken, keyRange: FakeKeyRange as never, warn: (m) => void warnings.push(m) }), { keys: 0, databases: [] });
  assert.equal(warnings.length, 1);
});
