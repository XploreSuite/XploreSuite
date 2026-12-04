/**
 * The OPFS folder of the store's database pool had another name before the
 * XploreSuite rename (lib/legacy-names.ts). OPFS can't rename a folder everywhere,
 * so the worker copies the old folder to POOL_DIRECTORY byte for byte once,
 * before it installs the pool, and deletes the old one after.
 *
 * Runs in the owner's worker, holding the owner lock (no other worker of this
 * build touches either folder meanwhile). A marker file next to the folders is
 * made before the first byte is copied and removed after the last: a marker found
 * at start means the new folder is incomplete, and it is copied again from the old
 * one, which is only deleted once a copy is whole. When the copy can't be made (a
 * tab of the old version still holds the files, storage full) the pool runs from
 * the old folder this time and the next start tries again.
 */
import { LEGACY_PREFIX } from '@/lib/legacy-names';
import { POOL_DIRECTORY } from './protocol';

export const LEGACY_POOL_DIRECTORY = `.${LEGACY_PREFIX}-store`;
export const POOL_COPY_MARKER = `${POOL_DIRECTORY}.copying`;
const CHUNK = 1 << 20;

type Dir = FileSystemDirectoryHandle & { values(): AsyncIterable<FileSystemHandle> };
type SyncHandle = {
  getSize(): number;
  read(buffer: Uint8Array, options: { at: number }): number;
  write(buffer: Uint8Array, options: { at: number }): number;
  truncate(size: number): void;
  flush(): void;
  close(): void;
};
type SyncFile = FileSystemFileHandle & { createSyncAccessHandle?: () => Promise<SyncHandle> };

function isNotFound(error: unknown): boolean {
  return (error as Error)?.name === 'NotFoundError' || (error as Error)?.name === 'TypeMismatchError';
}

async function child(root: FileSystemDirectoryHandle, name: string): Promise<FileSystemDirectoryHandle | null> {
  try {
    return await root.getDirectoryHandle(name);
  } catch (error) {
    if (isNotFound(error)) return null;
    throw error;
  }
}

async function hasFile(root: FileSystemDirectoryHandle, name: string): Promise<boolean> {
  try {
    await root.getFileHandle(name);
    return true;
  } catch (error) {
    if (isNotFound(error)) return false;
    throw error;
  }
}

async function remove(root: FileSystemDirectoryHandle, name: string): Promise<void> {
  try {
    await root.removeEntry(name, { recursive: true });
  } catch (error) {
    if (!isNotFound(error)) throw error;
  }
}

async function copyFile(from: SyncFile, to: SyncFile): Promise<void> {
  if (typeof from.createSyncAccessHandle === 'function' && typeof to.createSyncAccessHandle === 'function') {
    const source = await from.createSyncAccessHandle();
    try {
      const target = await to.createSyncAccessHandle();
      try {
        target.truncate(0);
        const size = source.getSize();
        const buffer = new Uint8Array(CHUNK);
        for (let at = 0; at < size;) {
          const read = source.read(buffer, { at });
          if (read <= 0) throw new Error(`short read at ${at} of ${size}`);
          let written = 0;
          while (written < read) written += target.write(buffer.subarray(written, read), { at: at + written });
          at += read;
        }
        target.flush();
      } finally {
        target.close();
      }
    } finally {
      source.close();
    }
    return;
  }
  // Without sync handles (not the store's worker): the whole file at once.
  const writable = await (to as FileSystemFileHandle & { createWritable(): Promise<FileSystemWritableFileStream> }).createWritable();
  await writable.write(await (await from.getFile()).arrayBuffer());
  await writable.close();
}

export async function copyTree(from: FileSystemDirectoryHandle, to: FileSystemDirectoryHandle): Promise<void> {
  for await (const entry of (from as Dir).values()) {
    if (entry.kind === 'directory') {
      await copyTree(entry as FileSystemDirectoryHandle, await to.getDirectoryHandle(entry.name, { create: true }));
    } else {
      await copyFile(entry as SyncFile, await to.getFileHandle(entry.name, { create: true }) as SyncFile);
    }
  }
}

/** The pool folder to install from: POOL_DIRECTORY, or the old one while it can't be copied. */
export async function poolDirectory(): Promise<string> {
  let root: FileSystemDirectoryHandle;
  try {
    root = await navigator.storage.getDirectory();
  } catch {
    return POOL_DIRECTORY;
  }
  try {
    const old = await child(root, LEGACY_POOL_DIRECTORY);
    if (!old) {
      await remove(root, POOL_COPY_MARKER);
      return POOL_DIRECTORY;
    }
    const interrupted = await hasFile(root, POOL_COPY_MARKER);
    if (!interrupted && await child(root, POOL_DIRECTORY)) {
      // Copied before; only the old folder's delete did not get through.
      await remove(root, LEGACY_POOL_DIRECTORY).catch(() => {});
      return POOL_DIRECTORY;
    }
    await root.getFileHandle(POOL_COPY_MARKER, { create: true });
    await remove(root, POOL_DIRECTORY);
    await copyTree(old, await root.getDirectoryHandle(POOL_DIRECTORY, { create: true }));
    await remove(root, POOL_COPY_MARKER);
  } catch (error) {
    console.warn('[store] could not move the pool folder to its new name; using the old one this time', error);
    try {
      await remove(root, POOL_DIRECTORY);
      await remove(root, POOL_COPY_MARKER);
    } catch {
      // The marker stays: the next start copies again.
    }
    return (await child(root, LEGACY_POOL_DIRECTORY).catch(() => null)) ? LEGACY_POOL_DIRECTORY : POOL_DIRECTORY;
  }
  await remove(root, LEGACY_POOL_DIRECTORY).catch(() => {});
  return POOL_DIRECTORY;
}
