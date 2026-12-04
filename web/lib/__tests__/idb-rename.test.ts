import 'fake-indexeddb/auto';
import { IDBFactory } from 'fake-indexeddb';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { legacyName } from '@/lib/legacy-names';
import { databaseName, resetDatabaseNamesForTests } from '@/lib/idb-rename';

const NAME = 'xploresuite-test-db';
const OLD = legacyName(NAME);
const MARKER = `xploresuite-idb-copy:${NAME}`;

function req<T>(r: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error);
  });
}

function txDone(tx: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

/** The old database as an older version left it: two stores, indexes, in-line, out-of-line and generated keys. */
async function seedOld(records = 450): Promise<void> {
  const open = indexedDB.open(OLD, 3);
  open.onupgradeneeded = () => {
    const db = open.result;
    const keyed = db.createObjectStore('keyed', { keyPath: 'key' });
    keyed.createIndex('scope', 'scope', { unique: false });
    keyed.createIndex('tags', 'tags', { multiEntry: true });
    keyed.createIndex('serial', 'serial', { unique: true });
    db.createObjectStore('loose');
    db.createObjectStore('counted', { keyPath: 'id', autoIncrement: true });
  };
  const db = await req(open);
  const tx = db.transaction(['keyed', 'loose', 'counted'], 'readwrite');
  for (let i = 0; i < records; i += 1) {
    tx.objectStore('keyed').put({ key: `k${String(i).padStart(4, '0')}`, scope: i % 3 === 0 ? 'a' : 'b', tags: ['t1', `t${i}`], serial: i });
  }
  tx.objectStore('loose').put({ v: 'x' }, ['compound', 1]);
  tx.objectStore('loose').put(new Uint8Array([1, 2, 3]), 'bytes');
  tx.objectStore('counted').put({ note: 'first' });
  tx.objectStore('counted').put({ note: 'second' });
  await txDone(tx);
  db.close();
}

async function exists(name: string): Promise<boolean> {
  return (await indexedDB.databases()).some((d) => d.name === name);
}

async function openPlain(name: string): Promise<IDBDatabase> {
  return req(indexedDB.open(name));
}

beforeEach(() => {
  globalThis.indexedDB = new IDBFactory();
  resetDatabaseNamesForTests();
  localStorage.clear();
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('databaseName', () => {
  it('answers the new name when there is nothing to copy, and creates nothing', async () => {
    expect(await databaseName(NAME)).toBe(NAME);
    expect(await exists(OLD)).toBe(false);
    expect(await exists(NAME)).toBe(false);
  });

  it('copies version, stores, indexes and every record, then deletes the old database', async () => {
    await seedOld();
    expect(await databaseName(NAME)).toBe(NAME);
    expect(await exists(OLD)).toBe(false);
    expect(localStorage.getItem(MARKER)).toBeNull();

    const db = await openPlain(NAME);
    expect(db.version).toBe(3);
    expect(Array.from(db.objectStoreNames).sort()).toEqual(['counted', 'keyed', 'loose']);
    const tx = db.transaction(['keyed', 'loose', 'counted'], 'readwrite');
    const keyed = tx.objectStore('keyed');
    expect(keyed.keyPath).toBe('key');
    expect(keyed.index('scope').unique).toBe(false);
    expect(keyed.index('tags').multiEntry).toBe(true);
    expect(keyed.index('serial').unique).toBe(true);
    expect(await req(keyed.count())).toBe(450);
    expect(await req(keyed.index('scope').count('a'))).toBe(150);
    expect(await req(keyed.index('tags').count('t1'))).toBe(450);
    expect(await req(keyed.get('k0449'))).toMatchObject({ serial: 449 });
    expect(await req(tx.objectStore('loose').get(['compound', 1]))).toEqual({ v: 'x' });
    expect(Array.from(await req(tx.objectStore('loose').get('bytes')) as Uint8Array)).toEqual([1, 2, 3]);
    const counted = tx.objectStore('counted');
    expect(counted.autoIncrement).toBe(true);
    expect(await req(counted.getAll())).toEqual([{ id: 1, note: 'first' }, { id: 2, note: 'second' }]);
    // The key generator goes on after the copied keys.
    expect(await req(counted.add({ note: 'third' }))).toBe(3);
    await txDone(tx);
    db.close();
  });

  it('the app opens the copy at its own version and its upgrade runs as before', async () => {
    await seedOld(5);
    const name = await databaseName(NAME);
    const open = indexedDB.open(name, 4);
    open.onupgradeneeded = (event) => {
      expect(event.oldVersion).toBe(3);
      open.result.createObjectStore('added');
    };
    const db = await req(open);
    expect(Array.from(db.objectStoreNames).sort()).toEqual(['added', 'counted', 'keyed', 'loose']);
    db.close();
  });

  it('two callers at once copy once and agree', async () => {
    await seedOld(50);
    const [a, b] = await Promise.all([databaseName(NAME), databaseName(NAME)]);
    expect([a, b]).toEqual([NAME, NAME]);
    resetDatabaseNamesForTests(); // as a second tab would
    expect(await databaseName(NAME)).toBe(NAME);
    const db = await openPlain(NAME);
    expect(await req(db.transaction('keyed').objectStore('keyed').count())).toBe(50);
    db.close();
  });

  it('redoes a copy that was interrupted, from the old database', async () => {
    await seedOld(30);
    // An earlier start got as far as a few records, then the tab closed.
    localStorage.setItem(MARKER, '1');
    const partial = indexedDB.open(NAME, 3);
    partial.onupgradeneeded = () => { partial.result.createObjectStore('keyed', { keyPath: 'key' }); };
    const pdb = await req(partial);
    await txDone((() => { const tx = pdb.transaction('keyed', 'readwrite'); tx.objectStore('keyed').put({ key: 'half' }); return tx; })());
    pdb.close();

    expect(await databaseName(NAME)).toBe(NAME);
    const db = await openPlain(NAME);
    const tx = db.transaction(['keyed', 'loose', 'counted']);
    expect(await req(tx.objectStore('keyed').count())).toBe(30);
    expect(await req(tx.objectStore('keyed').get('half'))).toBeUndefined();
    db.close();
    expect(await exists(OLD)).toBe(false);
    expect(localStorage.getItem(MARKER)).toBeNull();
  });

  it('only deletes the old one when a finished copy is there already', async () => {
    await seedOld(3);
    const done = indexedDB.open(NAME, 3);
    done.onupgradeneeded = () => { done.result.createObjectStore('keyed', { keyPath: 'key' }); };
    const ddb = await req(done);
    await txDone((() => { const tx = ddb.transaction('keyed', 'readwrite'); tx.objectStore('keyed').put({ key: 'newer' }); return tx; })());
    ddb.close();

    expect(await databaseName(NAME)).toBe(NAME);
    expect(await exists(OLD)).toBe(false);
    const db = await openPlain(NAME);
    expect(await req(db.transaction('keyed').objectStore('keyed').getAllKeys())).toEqual(['newer']);
    db.close();
  });

  it('keeps the user on the old database when the copy fails, and leaves it whole', async () => {
    await seedOld(20);
    const realPut = IDBObjectStore.prototype.put;
    vi.spyOn(IDBObjectStore.prototype, 'put').mockImplementation(function (this: IDBObjectStore, ...args: [unknown, IDBValidKey?]) {
      if (this.transaction.db.name === NAME) throw new DOMException('full', 'QuotaExceededError');
      return realPut.apply(this, args as never);
    });
    vi.spyOn(console, 'warn').mockImplementation(() => {});

    expect(await databaseName(NAME)).toBe(OLD);
    expect(await exists(NAME)).toBe(false);
    const db = await openPlain(OLD);
    expect(await req(db.transaction('keyed').objectStore('keyed').count())).toBe(20);
    db.close();

    // The next start copies again.
    vi.mocked(IDBObjectStore.prototype.put).mockRestore();
    resetDatabaseNamesForTests();
    expect(await databaseName(NAME)).toBe(NAME);
    expect(await exists(OLD)).toBe(false);
  });
});
