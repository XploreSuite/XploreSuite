/**
 * IndexedDB databases cannot be renamed, so a database the web app had under its
 * old name (lib/legacy-names.ts) is copied once to the new name: same version, same
 * object stores (keyPath, autoIncrement), same indexes (keyPath, unique, multiEntry)
 * and every record with its key, then the old one is deleted.
 *
 * Every place that opens one of the renamed databases asks `databaseName(name)`
 * first and opens what it answers:
 *  - the new name once the copy is done (or when there was nothing to copy);
 *  - the old name while a copy cannot be made (storage full, a browser error): the
 *    user keeps working on the old data, and the next start tries again.
 *
 * Safe against two tabs (one copy at a time per database, under a Web Lock; the
 * second finds the copy done) and against an interrupted copy: a marker in
 * localStorage is set before the first record is written and cleared only after the
 * last, and the old database is deleted only after that. A marker found at start
 * means the new database is incomplete: it is thrown away and copied again from the
 * old one, which is still there.
 */
import { legacyName } from './legacy-names';

/** Records per transaction while copying. */
const BATCH = 200;
const MARKER_PREFIX = 'xploresuite-idb-copy:';
const LOCK_PREFIX = 'xploresuite-idb-rename:';

const answers = new Map<string, Promise<string>>();

interface StoreShape {
  name: string;
  keyPath: string | string[] | null;
  autoIncrement: boolean;
  indexes: { name: string; keyPath: string | string[]; unique: boolean; multiEntry: boolean }[];
}

function request<T>(req: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new DOMException('IndexedDB request failed', 'UnknownError'));
  });
}

function transactionDone(tx: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onabort = () => reject(tx.error ?? new DOMException('IndexedDB transaction aborted', 'AbortError'));
    tx.onerror = () => reject(tx.error ?? new DOMException('IndexedDB transaction failed', 'UnknownError'));
  });
}

/** Opens `name` only if it exists: a database that isn't there is not created. */
function openExisting(name: string): Promise<IDBDatabase | null> {
  return new Promise((resolve, reject) => {
    let missing = false;
    const req = indexedDB.open(name);
    req.onupgradeneeded = (event) => {
      if ((event as IDBVersionChangeEvent).oldVersion === 0) {
        missing = true;
        req.transaction?.abort();
      }
    };
    req.onsuccess = () => {
      const db = req.result;
      db.onversionchange = () => db.close();
      resolve(db);
    };
    req.onerror = (event) => {
      if (missing) {
        event.preventDefault();
        resolve(null);
      } else {
        reject(req.error ?? new DOMException(`cannot open ${name}`, 'UnknownError'));
      }
    };
    // Another connection mid version change: wait for it, the open settles after.
    req.onblocked = () => {};
  });
}

function deleteDatabase(name: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.deleteDatabase(name);
    req.onsuccess = () => resolve();
    req.onerror = () => reject(req.error ?? new DOMException(`cannot delete ${name}`, 'UnknownError'));
    // An old tab still holds it: the delete finishes when that tab lets go
    // (every connection of this app closes on versionchange). Nothing waits for it.
    req.onblocked = () => resolve();
  });
}

function shapeOf(db: IDBDatabase): StoreShape[] {
  const names = Array.from(db.objectStoreNames);
  if (names.length === 0) return [];
  const tx = db.transaction(names, 'readonly');
  const shapes = names.map((name) => {
    const store = tx.objectStore(name);
    return {
      name,
      keyPath: store.keyPath as string | string[] | null,
      autoIncrement: store.autoIncrement,
      indexes: Array.from(store.indexNames).map((indexName) => {
        const index = store.index(indexName);
        return { name: indexName, keyPath: index.keyPath as string | string[], unique: index.unique, multiEntry: index.multiEntry };
      }),
    };
  });
  tx.abort();
  return shapes;
}

function createLike(name: string, version: number, shapes: StoreShape[]): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(name, version);
    req.onupgradeneeded = () => {
      const db = req.result;
      for (const shape of shapes) {
        const store = db.createObjectStore(shape.name, {
          ...(shape.keyPath !== null ? { keyPath: shape.keyPath } : {}),
          autoIncrement: shape.autoIncrement,
        });
        for (const index of shape.indexes) {
          store.createIndex(index.name, index.keyPath, { unique: index.unique, multiEntry: index.multiEntry });
        }
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new DOMException(`cannot create ${name}`, 'UnknownError'));
    req.onblocked = () => reject(new DOMException(`${name} is held open elsewhere`, 'InvalidStateError'));
  });
}

/** One batch of records after `after` (exclusive), in key order. */
async function readBatch(db: IDBDatabase, storeName: string, after: IDBValidKey | undefined): Promise<{ key: IDBValidKey; value: unknown }[]> {
  const tx = db.transaction(storeName, 'readonly');
  const store = tx.objectStore(storeName);
  const range = after === undefined ? undefined : IDBKeyRange.lowerBound(after, true);
  const out: { key: IDBValidKey; value: unknown }[] = [];
  await new Promise<void>((resolve, reject) => {
    const req = store.openCursor(range);
    req.onsuccess = () => {
      const cursor = req.result;
      if (!cursor) return resolve();
      out.push({ key: cursor.primaryKey, value: cursor.value });
      if (out.length >= BATCH) resolve();
      else cursor.continue();
    };
    req.onerror = () => reject(req.error);
  });
  return out;
}

async function copyRecords(from: IDBDatabase, to: IDBDatabase, shape: StoreShape): Promise<void> {
  let after: IDBValidKey | undefined;
  for (;;) {
    const batch = await readBatch(from, shape.name, after);
    if (batch.length === 0) return;
    const tx = to.transaction(shape.name, 'readwrite');
    const store = tx.objectStore(shape.name);
    // In-line keys come with the value; out-of-line keys are given as they were.
    for (const { key, value } of batch) {
      if (shape.keyPath !== null) store.put(value);
      else store.put(value, key);
    }
    await transactionDone(tx);
    if (batch.length < BATCH) return;
    after = batch[batch.length - 1].key;
  }
}

function marker(name: string): string {
  return MARKER_PREFIX + name;
}

function readMarker(name: string): boolean {
  try {
    return localStorage.getItem(marker(name)) !== null;
  } catch {
    return false;
  }
}

function writeMarker(name: string, on: boolean): void {
  try {
    if (on) localStorage.setItem(marker(name), String(Date.now()));
    else localStorage.removeItem(marker(name));
  } catch {
    // No localStorage: without the marker an interrupted copy is not seen, but
    // the old database stays until a copy has finished.
  }
}

/** Copies `oldName` to `name` if needed; answers the name to open. */
async function rename(name: string, oldName: string): Promise<string> {
  const old = await openExisting(oldName);
  if (!old) {
    writeMarker(name, false);
    return name;
  }
  try {
    const interrupted = readMarker(name);
    if (!interrupted) {
      const existing = await openExisting(name);
      if (existing) {
        // Copied before; only the old one's delete did not get through.
        existing.close();
        old.close();
        await deleteDatabase(oldName);
        return name;
      }
    }
    const shapes = shapeOf(old);
    writeMarker(name, true);
    if (interrupted) await deleteDatabase(name);
    const copy = await createLike(name, old.version, shapes);
    try {
      for (const shape of shapes) await copyRecords(old, copy, shape);
    } finally {
      copy.close();
    }
    writeMarker(name, false);
  } catch (error) {
    old.close();
    console.warn(`[storage] could not copy ${oldName} to ${name}; keeping the old one for now`, error);
    // Next start copies again from the old one, which is untouched; this one is not
    // used meanwhile. (A failed delete leaves the marker, which means the same.)
    try {
      await deleteDatabase(name);
      writeMarker(name, false);
    } catch {
      /* the marker stays: the copy is redone */
    }
    return oldName;
  }
  old.close();
  await deleteDatabase(oldName).catch(() => {});
  return name;
}

function underLock<T>(name: string, work: () => Promise<T>): Promise<T> {
  const locks = typeof navigator !== 'undefined' ? navigator.locks : undefined;
  return locks ? locks.request(LOCK_PREFIX + name, work) : work();
}

/**
 * The name to open for the database `name` (`xploresuite-…`), after copying its
 * data over from the old name if a browser still has it. Never rejects.
 */
export function databaseName(name: string): Promise<string> {
  if (typeof indexedDB === 'undefined') return Promise.resolve(name);
  let answer = answers.get(name);
  if (!answer) {
    const oldName = legacyName(name);
    // Unknown state (the old one could not even be looked at): stay on the old
    // name for this page, so nothing is written where the next start would not look.
    answer = underLock(name, () => rename(name, oldName)).catch((error) => {
      console.warn(`[storage] renaming ${oldName} failed`, error);
      return oldName;
    });
    // One answer per page: every module of this page opens the same database.
    answers.set(name, answer);
  }
  return answer;
}

/** Both names of a renamed database, for deleting it: what a browser has may be under either. */
export function bothDatabaseNames(name: string): [string, string] {
  return [name, legacyName(name)];
}

/** Tests only: forget the answers given so far. */
export function resetDatabaseNamesForTests(): void {
  answers.clear();
}
