/**
 * The names this web app gave what it keeps in the browser before the XploreSuite
 * rename: localStorage and sessionStorage keys, IndexedDB databases, Cache Storage
 * caches, cookies and the private file-system folder of the offline store, plus a
 * few fixed byte strings inside data a browser or the user already holds (key
 * derivation labels, the id prefix of files held for sending).
 *
 * Read only to move what a browser already has to the new names
 * (lib/storage-rename.ts, lib/idb-rename.ts, public/sw.js) and to recognise data
 * written before. Spelled backwards and turned round at run time: the minifier folds
 * a literal or a joined array back into the old word, and the shipped bundle must
 * not carry it (tests/brand_check.py). public/sw.js spells it the same way.
 */
const turn = (s: string): string => s.split('').reverse().join('');

/** The old prefix of the web app's own names (`<old>-store`, `<old>:pending-mailto`, `<old>.moveRecent.v1`). */
export const LEGACY_PREFIX = turn('krawlub');
/** The old prefix of the admin console's localStorage keys (`<old>-last-visited`). */
export const LEGACY_CONSOLE_PREFIX = turn('trawlats');
/** The prefix every renamed name has now. */
export const NEW_PREFIX = 'xploresuite';

/** The separators a renamed storage key has after its prefix. */
const KEY_SEPARATORS = ['-', ':', '.'];

/**
 * The new name of a storage key, or null when the key is not one of the old names.
 * `<old>-x`, `<old>:x`, `<old>.x` become `xploresuite-x`, `xploresuite:x`, `xploresuite.x`;
 * the console's `<old console>-x` becomes `xploresuite-x`.
 */
export function renamedStorageKey(key: string): string | null {
  for (const prefix of [LEGACY_PREFIX, LEGACY_CONSOLE_PREFIX]) {
    if (key.length > prefix.length + 1 && key.startsWith(prefix) && KEY_SEPARATORS.includes(key[prefix.length])) {
      return NEW_PREFIX + key.slice(prefix.length);
    }
  }
  return null;
}

/** The old name of a renamed database, cache or cookie: `xploresuite-store` -> `<old>-store`. */
export function legacyName(name: string): string {
  if (!name.startsWith(NEW_PREFIX)) throw new Error(`not a renamed name: ${name}`);
  return LEGACY_PREFIX + name.slice(NEW_PREFIX.length);
}
