/**
 * Moves the web app's localStorage and sessionStorage keys from their old names
 * (lib/legacy-names.ts) to the new ones, once, before anything reads them: the
 * first statement of the inline <head> script of every page (app/(main)/layout.tsx),
 * ahead of the theme, the boot skeleton and the desktop menu bar, which read
 * renamed keys before the first paint.
 *
 * Every key under an old prefix moves (`<old>-theme-cache` -> `xploresuite-theme-cache`,
 * `<old>:pending-mailto` -> `xploresuite:pending-mailto`, `<old>.push.endpoint.v1.<id>`
 * -> `xploresuite.push.endpoint.v1.<id>`). A new key that is already there wins and is
 * never overwritten; the old key goes only after its value is under the new name.
 * Keys that were dropped, not renamed (DROPPED), are removed. Running it again
 * changes nothing.
 */
import { LEGACY_CONSOLE_PREFIX, LEGACY_PREFIX, NEW_PREFIX } from './legacy-names';

const turn = (s: string): string => s.split('').reverse().join('');

/** Keys of the old names whose data is not kept: the old console's session tokens (admin/stores/authStore.ts). */
export const DROPPED_KEYS = [`${LEGACY_CONSOLE_PREFIX}-auth`];

/**
 * Self-contained (it is inlined into the page as text): the old prefixes and dropped
 * keys arrive spelled backwards, like everything else that names them.
 */
export function migrateLegacyStorage(win: Window, turnedPrefixes: string[], next: string, turnedDropped: string[]): void {
  var back = function (s: string) { return s.split('').reverse().join(''); };
  var prefixes: string[] = [];
  var dropped: string[] = [];
  for (var i = 0; i < turnedPrefixes.length; i++) prefixes.push(back(turnedPrefixes[i]));
  for (var d = 0; d < turnedDropped.length; d++) dropped.push(back(turnedDropped[d]));
  var renamed = function (key: string): string | null {
    for (var p = 0; p < prefixes.length; p++) {
      var pre = prefixes[p];
      var sep = key.charAt(pre.length);
      if (key.length > pre.length + 1 && key.indexOf(pre) === 0 && (sep === '-' || sep === ':' || sep === '.')) {
        return next + key.slice(pre.length);
      }
    }
    return null;
  };
  var stores: Storage[] = [];
  try { if (win.localStorage) stores.push(win.localStorage); } catch (e) { /* blocked */ }
  try { if (win.sessionStorage) stores.push(win.sessionStorage); } catch (e) { /* blocked */ }
  for (var s = 0; s < stores.length; s++) {
    var store = stores[s];
    var keys: string[] = [];
    try {
      for (var k = 0; k < store.length; k++) {
        var key = store.key(k);
        if (key !== null) keys.push(key);
      }
    } catch (e) {
      continue;
    }
    for (var j = 0; j < keys.length; j++) {
      var old = keys[j];
      var target = renamed(old);
      if (target === null) continue;
      try {
        if (dropped.indexOf(old) !== -1) { store.removeItem(old); continue; }
        var value = store.getItem(old);
        if (value === null) continue;
        if (store.getItem(target) === null) {
          try {
            store.setItem(target, value);
          } catch (e) {
            // Full: the same value under the new name fits once the old one is gone.
            store.removeItem(old);
            try { store.setItem(target, value); } catch (e2) { store.setItem(old, value); continue; }
          }
        }
        store.removeItem(old);
      } catch (e) {
        // Left under the old name; the next start tries again.
      }
    }
  }
}

/** The inline <head> statement that runs migrateLegacyStorage. Must stay first. */
export function legacyStorageBootScript(): string {
  const prefixes = [LEGACY_PREFIX, LEGACY_CONSOLE_PREFIX].map(turn);
  const dropped = DROPPED_KEYS.map(turn);
  return `try{(${migrateLegacyStorage.toString()})(window,${JSON.stringify(prefixes)},${JSON.stringify(NEW_PREFIX)},${JSON.stringify(dropped)});}catch(e){}`;
}

/** The same move, from code (tests, and windows that start without the layout's script). */
export function migrateLegacyStorageNow(win: Window = window): void {
  migrateLegacyStorage(win, [LEGACY_PREFIX, LEGACY_CONSOLE_PREFIX].map(turn), NEW_PREFIX, DROPPED_KEYS.map(turn));
}
