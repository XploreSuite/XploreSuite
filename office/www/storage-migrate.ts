// SPDX-License-Identifier: AGPL-3.0-only
// XploreSuite: moves what earlier builds of the office editor kept in this browser to the names it uses now, so that nobody
// loses a setting, a downloaded font or a CMYK profile by updating.
//
//   localStorage  '<old>-lang'             -> 'xs-office-lang'        (the page's language, playground only)
//                 '<old>.<setting>'        -> 'xs-office.<setting>'   (the editor's settings: settings.rs KEY_PREFIX)
//   IndexedDB     '<old>-settings'         -> 'xs-office-settings'    (the CMYK profile)
//                 '<old>-fonts'            -> 'xs-office-fonts'       (the fonts downloaded with Setup, in chunks)
//                 '<old>-subsets'          -> 'xs-office-subsets'     (blocks of fonts fetched before: a cache)
//                 '<old>-playground'       -> 'xs-office-playground'  (a file handed over by the playground page)
//
// The old names are the upstream product's. They are recognised by a fingerprint of their first 11 characters, not written
// here, so the shipped page holds no upstream name: the names themselves come from the browser (localStorage's keys and
// indexedDB.databases(), which every browser that runs the editor has: it needs WebGPU).
//
// localStorage: a value is copied only when the new key has none (a newer value is never overwritten), then the old key is
// removed; a copy that fails (storage full) keeps the old key, to be tried again at the next start. This part is synchronous
// and done before the editor reads its settings.
//
// IndexedDB: a database cannot be renamed. The new one is made with the old one's version and stores (key path,
// auto-increment, indexes), the records are copied store by store in small batches (a font is many 1 MiB chunks) with add(),
// which never overwrites a record already there, and only when every store is copied is the old database deleted. A copy that
// stops half way (the tab closed) leaves the old database in place; the next start copies again and adds only what is
// missing. The stores are copied in name order, so 'chunks' comes before 'fonts': a font is listed only once its chunks are
// there. Two tabs starting together take turns through a Web Lock; the second finds nothing left to move. A tab of an older
// build that still has the old database open delays its deletion until it closes (the copy is already done).

/** The prefix of the editor's settings in localStorage (`settings.rs` KEY_PREFIX). */
export const SETTINGS_PREFIX = 'xs-office.';
/** The prefix of the page's own localStorage keys and IndexedDB databases. */
export const NAME_PREFIX = 'xs-office-';
/** The page's own localStorage keys (after the prefix). */
export const LOCAL_KEYS: readonly string[] = ['lang'];
/** The page's IndexedDB databases (after the prefix). */
export const DATABASES: readonly string[] = ['settings', 'fonts', 'subsets', 'playground'];
/** The Web Lock two tabs share while they move the databases. */
export const LOCK_NAME = 'xs-office-storage-migration';
/** Records copied per transaction (font chunks are 1 MiB each). */
export const BATCH = 16;

/** The length of the old prefixes ('<old>-' and '<old>.'). */
const OLD_PREFIX_LENGTH = 11;
/** Fingerprints of the old prefixes: FNV-1a 32 of the prefix and of the prefix reversed. */
const OLD_NAME_PREFIX: Fingerprint = [0x5eb24941, 0x9a334135];
const OLD_SETTINGS_PREFIX: Fingerprint = [0xb3a3aca8, 0x346a2b40];

export type Fingerprint = readonly [number, number];

function fnv1a32(text: string): number {
  let hash = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash >>> 0;
}

export function fingerprint(text: string): Fingerprint {
  return [fnv1a32(text), fnv1a32([...text].reverse().join(''))];
}

function hasOldPrefix(name: string, old: Fingerprint): boolean {
  if (name.length <= OLD_PREFIX_LENGTH) {
    return false;
  }
  const [a, b] = fingerprint(name.slice(0, OLD_PREFIX_LENGTH));
  return a === old[0] && b === old[1];
}

/** The key a localStorage key of an earlier build moves to, or null when it is not one. */
export function newKeyOf(key: string): string | null {
  if (hasOldPrefix(key, OLD_SETTINGS_PREFIX)) {
    return SETTINGS_PREFIX + key.slice(OLD_PREFIX_LENGTH);
  }
  const rest = key.slice(OLD_PREFIX_LENGTH);
  return hasOldPrefix(key, OLD_NAME_PREFIX) && LOCAL_KEYS.includes(rest) ? NAME_PREFIX + rest : null;
}

/** The database an IndexedDB database of an earlier build moves to, or null when it is not one. */
export function newDatabaseOf(name: string): string | null {
  const rest = name.slice(OLD_PREFIX_LENGTH);
  return hasOldPrefix(name, OLD_NAME_PREFIX) && DATABASES.includes(rest) ? NAME_PREFIX + rest : null;
}

/** The part of the browser the move uses (fakes in the tests). */
export interface MigrationEnv {
  localStorage?: Storage | null;
  indexedDB?: IDBFactory | null;
  keyRange?: { lowerBound(key: IDBValidKey, open?: boolean): IDBKeyRange } | null;
  locks?: { request<T>(name: string, callback: () => Promise<T>): Promise<T> } | null;
  warn(message: string): void;
}

/** What was moved (for the tests and the console). */
export interface MigrationResult {
  keys: number;
  databases: string[];
}

/** Move the localStorage keys of an earlier build. Returns how many were moved. Synchronous. */
export function migrateLocalStorage(storage: Storage, warn: (message: string) => void): number {
  const keys: string[] = [];
  try {
    for (let i = 0; i < storage.length; i++) {
      const key = storage.key(i);
      if (key !== null) {
        keys.push(key);
      }
    }
  } catch (error) {
    warn(`office: localStorage cannot be read (${error})`);
    return 0;
  }
  let moved = 0;
  for (const key of keys) {
    const target = newKeyOf(key);
    if (!target) {
      continue;
    }
    try {
      const value = storage.getItem(key);
      if (value === null) {
        continue;
      }
      if (storage.getItem(target) === null) {
        storage.setItem(target, value);
      }
      storage.removeItem(key);
      moved += 1;
    } catch (error) {
      warn(`office: the setting ${target} is kept under its old key for now (${error})`);
    }
  }
  return moved;
}

function request<T>(req: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

function done(tx: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error ?? new Error('the transaction was aborted'));
  });
}

function open(idb: IDBFactory, name: string, version?: number, upgrade?: (db: IDBDatabase, oldVersion: number) => void): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = version === undefined ? idb.open(name) : idb.open(name, version);
    req.onupgradeneeded = (event) => {
      try {
        upgrade?.(req.result, event.oldVersion);
      } catch (error) {
        req.transaction?.abort();
        reject(error);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

function storeNames(db: IDBDatabase): string[] {
  return Array.from(db.objectStoreNames).sort();
}

/** The new database with the old one's version and every store of it (made when missing). */
async function openTarget(idb: IDBFactory, old: IDBDatabase, target: string): Promise<IDBDatabase> {
  const shapes = storeNames(old).map((name) => {
    const store = old.transaction(name, 'readonly').objectStore(name);
    const indexes = Array.from(store.indexNames).map((index) => {
      const i = store.index(index);
      return { name: index, keyPath: i.keyPath, unique: i.unique, multiEntry: i.multiEntry };
    });
    return { name, keyPath: store.keyPath, autoIncrement: store.autoIncrement, indexes };
  });
  const db = await open(idb, target, old.version, (db) => {
    for (const shape of shapes) {
      if (db.objectStoreNames.contains(shape.name)) {
        continue;
      }
      const store = db.createObjectStore(shape.name, { keyPath: shape.keyPath, autoIncrement: shape.autoIncrement });
      for (const index of shape.indexes) {
        store.createIndex(index.name, index.keyPath, { unique: index.unique, multiEntry: index.multiEntry });
      }
    }
  });
  const missing = shapes.filter((s) => !db.objectStoreNames.contains(s.name)).map((s) => s.name);
  if (missing.length > 0) {
    db.close();
    throw new Error(`${target} exists without the stores ${missing.join(', ')}`);
  }
  return db;
}

/** Copy one store, in batches, adding only the records the target lacks. */
async function copyStore(from: IDBDatabase, to: IDBDatabase, name: string, keyRange: NonNullable<MigrationEnv['keyRange']>): Promise<void> {
  let after: IDBValidKey | undefined;
  for (;;) {
    const source = from.transaction(name, 'readonly').objectStore(name);
    const range = after === undefined ? null : keyRange.lowerBound(after, true);
    const [keys, values] = await Promise.all([request(source.getAllKeys(range, BATCH)), request(source.getAll(range, BATCH))]);
    if (keys.length === 0) {
      return;
    }
    const tx = to.transaction(name, 'readwrite');
    const target = tx.objectStore(name);
    keys.forEach((key, i) => {
      const add = target.keyPath === null ? target.add(values[i], key) : target.add(values[i]);
      add.onerror = (event) => {
        if (add.error?.name === 'ConstraintError') {
          // Already there (copied by an earlier, interrupted run, or written since): keep it.
          event.preventDefault();
          event.stopPropagation();
        }
      };
    });
    await done(tx);
    if (keys.length < BATCH) {
      return;
    }
    after = keys[keys.length - 1];
  }
}

function deleteDatabase(idb: IDBFactory, name: string): Promise<void> {
  return new Promise((resolve) => {
    const req = idb.deleteDatabase(name);
    req.onsuccess = () => resolve();
    req.onerror = () => resolve();
    // Another tab (an older build) still has it open: it is deleted when that tab closes; nothing here waits for it.
    req.onblocked = () => resolve();
  });
}

/** Move the IndexedDB databases of an earlier build. Returns the new names of those moved. */
export async function migrateDatabases(idb: IDBFactory, keyRange: NonNullable<MigrationEnv['keyRange']>, warn: (message: string) => void): Promise<string[]> {
  if (typeof idb.databases !== 'function') {
    return [];
  }
  const moved: string[] = [];
  for (const info of await idb.databases()) {
    const name = info.name;
    const target = name ? newDatabaseOf(name) : null;
    if (!name || !target) {
      continue;
    }
    let from: IDBDatabase | null = null;
    let to: IDBDatabase | null = null;
    try {
      from = await open(idb, name);
      to = await openTarget(idb, from, target);
      for (const store of storeNames(from)) {
        await copyStore(from, to, store, keyRange);
      }
    } catch (error) {
      warn(`office: ${target} was not moved yet; the earlier copy is kept (${error})`);
      continue;
    } finally {
      from?.close();
      to?.close();
    }
    await deleteDatabase(idb, name);
    moved.push(target);
  }
  return moved;
}

/**
 * Move everything an earlier build kept. The localStorage part is done before this returns its promise (synchronously); the
 * promise settles when the databases are moved, and never rejects.
 */
export function migrateLegacyStorage(env: MigrationEnv): Promise<MigrationResult> {
  let keys = 0;
  if (env.localStorage) {
    keys = migrateLocalStorage(env.localStorage, env.warn);
  }
  const idb = env.indexedDB;
  const keyRange = env.keyRange;
  if (!idb || !keyRange) {
    return Promise.resolve({ keys, databases: [] });
  }
  const run = () => migrateDatabases(idb, keyRange, env.warn);
  return (env.locks ? env.locks.request(LOCK_NAME, run) : run()).then(
    (databases) => ({ keys, databases }),
    (error: unknown) => {
      env.warn(`office: the earlier storage was not moved (${error})`);
      return { keys, databases: [] };
    },
  );
}
