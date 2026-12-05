import 'fake-indexeddb/auto';
import { describe, it, expect, beforeEach, vi } from 'vitest';

/**
 * What survives a kill lives in IndexedDB, which the other tests don't have: they run on
 * the fallback in memory. A fresh module here is what a restart of the app sees.
 */

const fresh = async () => {
  vi.resetModules();
  return { store: await import('@/lib/mail-import/checkpoints') };
};

const checkpoint = (key: string, scope = 'a') => ({ key, scope, fileName: 'f', done: 3, imported: 3, updatedAt: Date.now() });

beforeEach(async () => {
  const { store } = await fresh();
  await store.clearAllCheckpoints();
});

describe('what an import keeps on disk', () => {
  it('a checkpoint is still there after a restart, with nothing in memory', async () => {
    const before = await fresh();
    await before.store.writeCheckpoint(checkpoint('ca'));
    const after = await fresh();
    expect(await after.store.readCheckpoint('ca')).not.toBeNull();
  });

  it('a sign-out takes that account\'s checkpoints, and leaves the others', async () => {
    const { store } = await fresh();
    await store.writeCheckpoint(checkpoint('ca', 'a'));
    await store.writeCheckpoint(checkpoint('cb', 'b'));
    await store.clearCheckpointsFor('a');
    expect(await store.readCheckpoint('ca')).toBeNull();
    expect(await store.readCheckpoint('cb')).not.toBeNull();
  });

  it('signing everyone out takes every checkpoint along', async () => {
    const { store } = await fresh();
    await store.writeCheckpoint(checkpoint('ca', 'a'));
    await store.clearAllCheckpoints();
    expect(await (await fresh()).store.readCheckpoint('ca')).toBeNull();
  });

  it('a database from before this version keeps its checkpoints', async () => {
    await new Promise<void>((resolve, reject) => {
      const request = indexedDB.open('xploresuite-mail-import', 1);
      request.onupgradeneeded = () => {
        request.result.createObjectStore('checkpoints', { keyPath: 'key' }).createIndex('scope', 'scope');
      };
      request.onsuccess = () => {
        const db = request.result;
        const tx = db.transaction('checkpoints', 'readwrite');
        tx.objectStore('checkpoints').put(checkpoint('old'));
        tx.oncomplete = () => {
          db.close();
          resolve();
        };
      };
      request.onerror = () => reject(request.error);
    });
    const { store } = await fresh();
    expect(await store.readCheckpoint('old')).not.toBeNull();
  });
});
