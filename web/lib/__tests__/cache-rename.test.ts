import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { LEGACY_PREFIX } from '@/lib/legacy-names';
import { isLegacyCacheName, moveLegacyCaches, renamedCacheKey, resetLegacyCacheMoveForTests } from '@/lib/cache-rename';

const ORIGIN = 'https://mail.example.org';

/** Cache Storage in memory: what the page and the worker use of it. */
class MemoryCache {
  entries = new Map<string, string>();
  failPut = false;
  async keys() { return [...this.entries.keys()].map((url) => ({ url })); }
  async match(key: string | { url: string }) {
    const body = this.entries.get(typeof key === 'string' ? new URL(key, ORIGIN).href : key.url);
    return body === undefined ? undefined : new Response(body);
  }
  async put(key: string, response: Response) {
    if (this.failPut) throw new DOMException('full', 'QuotaExceededError');
    this.entries.set(new URL(key, ORIGIN).href, await response.text());
  }
}

class MemoryCaches {
  stores = new Map<string, MemoryCache>();
  async has(name: string) { return this.stores.has(name); }
  async open(name: string) {
    if (!this.stores.has(name)) this.stores.set(name, new MemoryCache());
    return this.stores.get(name)!;
  }
  async delete(name: string) { return this.stores.delete(name); }
  async keys() { return [...this.stores.keys()]; }
}

let memory: MemoryCaches;

beforeEach(() => {
  memory = new MemoryCaches();
  (globalThis as { caches?: unknown }).caches = memory;
  resetLegacyCacheMoveForTests();
});

afterEach(() => {
  delete (globalThis as { caches?: unknown }).caches;
});

describe('moveLegacyCaches', () => {
  it('moves entries to the new caches, private keys to the new path, and deletes the old caches', async () => {
    const state = await memory.open(`${LEGACY_PREFIX}-sw-state-v1`);
    await state.put(`/__${LEGACY_PREFIX}/offline-shell`, new Response('{"on":true}'));
    const push = await memory.open(`${LEGACY_PREFIX}-push-state-v1`);
    await push.put('/__push-state/prefs', new Response('{"sound":false}'));

    await moveLegacyCaches();

    expect(await memory.has(`${LEGACY_PREFIX}-sw-state-v1`)).toBe(false);
    expect(await memory.has(`${LEGACY_PREFIX}-push-state-v1`)).toBe(false);
    expect(await (await (await memory.open('xploresuite-sw-state-v1')).match('/__xploresuite/offline-shell'))!.text()).toBe('{"on":true}');
    expect(await (await (await memory.open('xploresuite-push-state-v1')).match('/__push-state/prefs'))!.text()).toBe('{"sound":false}');
  });

  it('never overwrites what the new cache has already', async () => {
    await (await memory.open('xploresuite-push-state-v1')).put('/__push-state/prefs', new Response('new'));
    await (await memory.open(`${LEGACY_PREFIX}-push-state-v1`)).put('/__push-state/prefs', new Response('old'));
    await (await memory.open(`${LEGACY_PREFIX}-push-state-v1`)).put('/__push-state/quiet-logins', new Response('{"a":true}'));
    await moveLegacyCaches();
    const cache = await memory.open('xploresuite-push-state-v1');
    expect(await (await cache.match('/__push-state/prefs'))!.text()).toBe('new');
    expect(await (await cache.match('/__push-state/quiet-logins'))!.text()).toBe('{"a":true}');
  });

  it('keeps the old cache when the copy fails, and moves it at the next start', async () => {
    await (await memory.open(`${LEGACY_PREFIX}-sw-state-v1`)).put('/x', new Response('kept'));
    (await memory.open('xploresuite-sw-state-v1')).failPut = true;
    await moveLegacyCaches();
    expect(await memory.has(`${LEGACY_PREFIX}-sw-state-v1`)).toBe(true);
    (await memory.open('xploresuite-sw-state-v1')).failPut = false;
    resetLegacyCacheMoveForTests();
    await moveLegacyCaches();
    expect(await memory.has(`${LEGACY_PREFIX}-sw-state-v1`)).toBe(false);
    expect(await (await (await memory.open('xploresuite-sw-state-v1')).match('/x'))!.text()).toBe('kept');
  });

  it('runs once per page and does nothing without old caches', async () => {
    await moveLegacyCaches();
    await moveLegacyCaches();
    expect(await memory.keys()).toEqual([]);
  });

  it('tells the old names apart and maps the private path', () => {
    expect(isLegacyCacheName(`${LEGACY_PREFIX}-shell-build1`)).toBe(true);
    expect(isLegacyCacheName('xploresuite-shell-build1')).toBe(false);
    expect(isLegacyCacheName('xs-direct-push-v1')).toBe(false);
    expect(renamedCacheKey(`${ORIGIN}/__${LEGACY_PREFIX}/handoff/1/`)).toBe(`${ORIGIN}/__xploresuite/handoff/1/`);
  });
});
