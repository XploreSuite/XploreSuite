import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { LEGACY_PREFIX } from '@/lib/legacy-names';
import { POOL_DIRECTORY } from '@/lib/store/worker/protocol';
import { LEGACY_POOL_DIRECTORY, POOL_COPY_MARKER, poolDirectory } from '@/lib/store/worker/pool-rename';

/** OPFS in memory, with the sync access handles a dedicated worker has. */
class MemFile {
  kind = 'file' as const;
  data: Uint8Array = new Uint8Array(0);
  held = false;
  failWrites = false;
  constructor(public name: string) {}
  async createSyncAccessHandle() {
    if (this.held) throw new DOMException('held', 'NoModificationAllowedError');
    this.held = true;
    const file = this;
    return {
      getSize: () => file.data.length,
      read(buffer: Uint8Array, { at }: { at: number }) {
        const part = file.data.subarray(at, at + buffer.length);
        buffer.set(part);
        return part.length;
      },
      write(buffer: Uint8Array, { at }: { at: number }) {
        if (file.failWrites) throw new DOMException('full', 'QuotaExceededError');
        const next = new Uint8Array(Math.max(file.data.length, at + buffer.length));
        next.set(file.data);
        next.set(buffer, at);
        file.data = next;
        return buffer.length;
      },
      truncate(size: number) { file.data = file.data.slice(0, size); },
      flush() {},
      close() { file.held = false; },
    };
  }
}

class MemDir {
  kind = 'directory' as const;
  children = new Map<string, MemDir | MemFile>();
  constructor(public name: string) {}
  async getDirectoryHandle(name: string, opts?: { create?: boolean }) {
    const found = this.children.get(name);
    if (found instanceof MemDir) return found;
    if (found) throw new DOMException('file', 'TypeMismatchError');
    if (!opts?.create) throw new DOMException('missing', 'NotFoundError');
    const dir = new MemDir(name);
    this.children.set(name, dir);
    return dir;
  }
  async getFileHandle(name: string, opts?: { create?: boolean }) {
    const found = this.children.get(name);
    if (found instanceof MemFile) return found;
    if (found) throw new DOMException('dir', 'TypeMismatchError');
    if (!opts?.create) throw new DOMException('missing', 'NotFoundError');
    const file = new MemFile(name);
    this.children.set(name, file);
    return file;
  }
  async removeEntry(name: string) {
    if (!this.children.delete(name)) throw new DOMException('missing', 'NotFoundError');
  }
  async *values() { yield* this.children.values(); }
}

let root: MemDir;

function bytes(n: number, seed: number): Uint8Array {
  return Uint8Array.from({ length: n }, (_, i) => (i * 31 + seed) & 0xff);
}

async function seedOldPool(): Promise<{ big: Uint8Array; small: Uint8Array }> {
  const old = await root.getDirectoryHandle(LEGACY_POOL_DIRECTORY, { create: true });
  const opaque = await old.getDirectoryHandle('.opaque', { create: true });
  const big = bytes(2.5 * (1 << 20), 7); // more than one copy chunk
  const small = bytes(100, 3);
  (await opaque.getFileHandle('slot-a', { create: true })).data = big;
  (await opaque.getFileHandle('slot-b', { create: true })).data = small;
  return { big, small };
}

async function file(dir: string, ...path: string[]): Promise<MemFile> {
  let at = await root.getDirectoryHandle(dir);
  for (const part of path.slice(0, -1)) at = await at.getDirectoryHandle(part);
  return at.getFileHandle(path[path.length - 1]);
}

beforeEach(() => {
  root = new MemDir('');
  vi.stubGlobal('navigator', { ...navigator, storage: { getDirectory: async () => root } });
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('poolDirectory', () => {
  it('uses the new folder when there is no old one', async () => {
    expect(LEGACY_POOL_DIRECTORY).toBe(`.${LEGACY_PREFIX}-store`);
    expect(await poolDirectory()).toBe(POOL_DIRECTORY);
    expect(root.children.size).toBe(0);
  });

  it('copies the old folder byte for byte, then deletes it and the marker', async () => {
    const { big, small } = await seedOldPool();
    expect(await poolDirectory()).toBe(POOL_DIRECTORY);
    expect((await file(POOL_DIRECTORY, '.opaque', 'slot-a')).data).toEqual(big);
    expect((await file(POOL_DIRECTORY, '.opaque', 'slot-b')).data).toEqual(small);
    expect(root.children.has(LEGACY_POOL_DIRECTORY)).toBe(false);
    expect(root.children.has(POOL_COPY_MARKER)).toBe(false);
  });

  it('copies again over an interrupted copy', async () => {
    const { small } = await seedOldPool();
    await root.getFileHandle(POOL_COPY_MARKER, { create: true });
    const half = await root.getDirectoryHandle(POOL_DIRECTORY, { create: true });
    (await (await half.getDirectoryHandle('.opaque', { create: true })).getFileHandle('slot-b', { create: true })).data = small.slice(0, 10);
    expect(await poolDirectory()).toBe(POOL_DIRECTORY);
    expect((await file(POOL_DIRECTORY, '.opaque', 'slot-b')).data).toEqual(small);
    expect(root.children.has(LEGACY_POOL_DIRECTORY)).toBe(false);
  });

  it('deletes a leftover old folder once a finished copy is there', async () => {
    await seedOldPool();
    const done = await root.getDirectoryHandle(POOL_DIRECTORY, { create: true });
    (await done.getFileHandle('newer', { create: true })).data = bytes(4, 1);
    expect(await poolDirectory()).toBe(POOL_DIRECTORY);
    expect(root.children.has(LEGACY_POOL_DIRECTORY)).toBe(false);
    expect((await file(POOL_DIRECTORY, 'newer')).data).toEqual(bytes(4, 1));
  });

  it('runs from the old folder while its files are held, untouched, and copies at the next start', async () => {
    const { big } = await seedOldPool();
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    (await file(LEGACY_POOL_DIRECTORY, '.opaque', 'slot-a')).held = true; // a tab of the old version
    expect(await poolDirectory()).toBe(LEGACY_POOL_DIRECTORY);
    expect(root.children.has(POOL_DIRECTORY)).toBe(false);
    expect(root.children.has(POOL_COPY_MARKER)).toBe(false);
    expect((await file(LEGACY_POOL_DIRECTORY, '.opaque', 'slot-a')).data).toEqual(big);

    (await file(LEGACY_POOL_DIRECTORY, '.opaque', 'slot-a')).held = false;
    expect(await poolDirectory()).toBe(POOL_DIRECTORY);
    expect((await file(POOL_DIRECTORY, '.opaque', 'slot-a')).data).toEqual(big);
  });
});
