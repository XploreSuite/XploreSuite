import { afterEach, describe, expect, it } from 'vitest';
import { LEGACY_CONSOLE_PREFIX, LEGACY_PREFIX, legacyName, renamedStorageKey } from '@/lib/legacy-names';
import { legacyStorageBootScript, migrateLegacyStorageNow } from '@/lib/storage-rename';

const OLD = LEGACY_PREFIX;

afterEach(() => {
  localStorage.clear();
  sessionStorage.clear();
});

describe('legacy names', () => {
  it('maps every old separator to the new prefix and leaves other keys alone', () => {
    expect(renamedStorageKey(`${OLD}-theme-cache`)).toBe('xploresuite-theme-cache');
    expect(renamedStorageKey(`${OLD}:pending-mailto`)).toBe('xploresuite:pending-mailto');
    expect(renamedStorageKey(`${OLD}.moveRecent.v1`)).toBe('xploresuite.moveRecent.v1');
    expect(renamedStorageKey(`${LEGACY_CONSOLE_PREFIX}-last-visited`)).toBe('xploresuite-last-visited');
    expect(renamedStorageKey('theme-storage')).toBeNull();
    expect(renamedStorageKey(`${OLD}`)).toBeNull();
    expect(renamedStorageKey(`${OLD}x-thing`)).toBeNull();
    expect(legacyName('xploresuite-store')).toBe(`${OLD}-store`);
    expect(() => legacyName('xs-theme')).toThrow();
  });

  it('keeps the old words out of the inline script it builds', () => {
    const script = legacyStorageBootScript();
    expect(script).not.toMatch(new RegExp(`${OLD}|${LEGACY_CONSOLE_PREFIX}`, 'i'));
    expect(script.startsWith('try{(')).toBe(true);
  });
});

describe('migrateLegacyStorage', () => {
  it('moves old keys in both storages to the new names and removes the old ones', () => {
    localStorage.setItem(`${OLD}-theme-cache`, '{"v":1}');
    localStorage.setItem(`${OLD}.push.endpoint.v1.acc-1`, 'https://push.example/1');
    localStorage.setItem(`${LEGACY_CONSOLE_PREFIX}-last-visited`, '/admin/x');
    sessionStorage.setItem(`${OLD}-lite:pending-path`, '/mail/inbox');
    localStorage.setItem('theme-storage', 'kept');

    migrateLegacyStorageNow(window);

    expect(localStorage.getItem('xploresuite-theme-cache')).toBe('{"v":1}');
    expect(localStorage.getItem('xploresuite.push.endpoint.v1.acc-1')).toBe('https://push.example/1');
    expect(localStorage.getItem('xploresuite-last-visited')).toBe('/admin/x');
    expect(sessionStorage.getItem('xploresuite-lite:pending-path')).toBe('/mail/inbox');
    expect(localStorage.getItem(`${OLD}-theme-cache`)).toBeNull();
    expect(sessionStorage.getItem(`${OLD}-lite:pending-path`)).toBeNull();
    expect(localStorage.getItem('theme-storage')).toBe('kept');
  });

  it('never overwrites a new key that is already there, and still drops the old one', () => {
    localStorage.setItem('xploresuite-menu-bar', 'pinned');
    localStorage.setItem(`${OLD}-menu-bar`, 'hidden');
    migrateLegacyStorageNow(window);
    expect(localStorage.getItem('xploresuite-menu-bar')).toBe('pinned');
    expect(localStorage.getItem(`${OLD}-menu-bar`)).toBeNull();
  });

  it('is idempotent', () => {
    localStorage.setItem(`${OLD}:mail-search`, 'a');
    migrateLegacyStorageNow(window);
    const once = { ...localStorage };
    migrateLegacyStorageNow(window);
    expect({ ...localStorage }).toEqual(once);
    expect(localStorage.getItem('xploresuite:mail-search')).toBe('a');
  });

  it('drops the old console session tokens instead of moving them', () => {
    sessionStorage.setItem(`${LEGACY_CONSOLE_PREFIX}-auth`, '{"token":"x"}');
    migrateLegacyStorageNow(window);
    expect(sessionStorage.getItem(`${LEGACY_CONSOLE_PREFIX}-auth`)).toBeNull();
    expect(sessionStorage.getItem('xploresuite-auth')).toBeNull();
  });

  it('keeps the value when the storage is full: the move frees the room first', () => {
    localStorage.setItem(`${OLD}-boot-hints`, 'hints');
    const real = Storage.prototype.setItem;
    let refused = false;
    Storage.prototype.setItem = function (this: Storage, key: string, value: string) {
      if (key === 'xploresuite-boot-hints' && !refused) {
        refused = true;
        throw new DOMException('full', 'QuotaExceededError');
      }
      return real.call(this, key, value);
    };
    try {
      migrateLegacyStorageNow(window);
    } finally {
      Storage.prototype.setItem = real;
    }
    expect(refused).toBe(true);
    expect(localStorage.getItem('xploresuite-boot-hints')).toBe('hints');
    expect(localStorage.getItem(`${OLD}-boot-hints`)).toBeNull();
  });

  it('runs as the inline script text the layout embeds', () => {
    localStorage.setItem(`${OLD}-delegate-names`, '["a"]');
    new Function(legacyStorageBootScript())();
    expect(localStorage.getItem('xploresuite-delegate-names')).toBe('["a"]');
    expect(localStorage.getItem(`${OLD}-delegate-names`)).toBeNull();
  });

  it('does nothing harmful when storage is blocked', () => {
    const blocked = {} as Window;
    Object.defineProperty(blocked, 'localStorage', { get() { throw new DOMException('blocked', 'SecurityError'); } });
    Object.defineProperty(blocked, 'sessionStorage', { get() { throw new DOMException('blocked', 'SecurityError'); } });
    expect(() => migrateLegacyStorageNow(blocked)).not.toThrow();
  });
});
