// SPDX-License-Identifier: AGPL-3.0-only
/**
 * XploreSuite office: unsaved edits kept in this browser (IndexedDB) until the server has them.
 * Written when a save cannot reach the server (offline, the session ended) and when the session is
 * about to end, so a sign-in again, a reload or a lost connection never loses work; read back when
 * the same file opens again, where the user chooses to restore or discard them.
 */

const DB = "xploresuite-office";
const STORE = "drafts";

export interface OfficeDraft {
  /** Store-form node id. */
  key: string;
  name: string;
  /** The version (blobId) the edits started from. */
  baseVersion: string;
  bytes: ArrayBuffer;
  savedAt: number;
}

function open(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === "undefined") return Promise.resolve(null);
  return new Promise((resolve) => {
    const req = indexedDB.open(DB, 1);
    req.onupgradeneeded = () => {
      if (!req.result.objectStoreNames.contains(STORE)) req.result.createObjectStore(STORE, { keyPath: "key" });
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => resolve(null);
    req.onblocked = () => resolve(null);
  });
}

async function run<T>(mode: IDBTransactionMode, body: (store: IDBObjectStore) => IDBRequest<T> | void): Promise<T | undefined> {
  const db = await open();
  if (!db) return undefined;
  try {
    return await new Promise<T | undefined>((resolve, reject) => {
      const tx = db.transaction(STORE, mode);
      const req = body(tx.objectStore(STORE));
      tx.oncomplete = () => resolve(req ? (req.result as T) : undefined);
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error);
    });
  } finally {
    db.close();
  }
}

export async function putDraft(draft: OfficeDraft): Promise<boolean> {
  try {
    await run("readwrite", (s) => s.put(draft));
    return true;
  } catch {
    return false;
  }
}

export async function getDraft(key: string): Promise<OfficeDraft | null> {
  try {
    const d = await run<OfficeDraft | undefined>("readonly", (s) => s.get(key));
    return d && d.bytes instanceof ArrayBuffer ? d : null;
  } catch {
    return null;
  }
}

export async function deleteDraft(key: string): Promise<void> {
  try {
    await run("readwrite", (s) => s.delete(key));
  } catch {
    /* nothing to keep */
  }
}
