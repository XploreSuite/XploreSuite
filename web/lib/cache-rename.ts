/**
 * Page side of the Cache Storage rename (public/sw.js moveLegacyCaches does the
 * same in the worker): the entries of a cache under its old name (lib/legacy-names.ts)
 * move into the cache of the new name, keys under the old private path to
 * /__xploresuite/, an entry the new cache already has winning. The old cache is
 * deleted only once every entry is over. Whichever of page and worker runs first
 * moves them; the other finds nothing left.
 */
import { LEGACY_PREFIX, legacyName } from './legacy-names';

/** The caches the worker keeps across restarts (sw.js RENAMED_CACHE_SUFFIXES). */
export const RENAMED_CACHES = ['xploresuite-sw-state-v1', 'xploresuite-push-state-v1', 'xploresuite-launch-handoff-v1'];

/** Every cache this app had under the old names: the ones above and each build's shell. */
export function isLegacyCacheName(name: string): boolean {
  return name.startsWith(`${LEGACY_PREFIX}-`);
}

export function renamedCacheKey(url: string): string {
  return url.replace(`/__${LEGACY_PREFIX}/`, '/__xploresuite/');
}

async function moveOne(api: CacheStorage, name: string): Promise<void> {
  const oldName = legacyName(name);
  if (!(await api.has(oldName))) return;
  const from = await api.open(oldName);
  const to = await api.open(name);
  for (const request of await from.keys()) {
    const key = renamedCacheKey(request.url);
    if (await to.match(key)) continue;
    const response = await from.match(request);
    if (response) await to.put(key, response);
  }
  await api.delete(oldName);
}

let moved: Promise<void> | null = null;

/** Moves the old caches once per page; never rejects (what failed stays for the next start). */
export function moveLegacyCaches(): Promise<void> {
  if (!moved) {
    moved = (async () => {
      let api: CacheStorage;
      try {
        if (typeof caches === 'undefined' || !caches || typeof caches.has !== 'function') return;
        api = caches;
      } catch {
        return; // a sandboxed frame throws on any read of `caches`
      }
      for (const name of RENAMED_CACHES) {
        try {
          await moveOne(api, name);
        } catch {
          // stays under the old name; moved at the next start
        }
      }
    })();
  }
  return moved;
}

/** Tests only. */
export function resetLegacyCacheMoveForTests(): void {
  moved = null;
}
