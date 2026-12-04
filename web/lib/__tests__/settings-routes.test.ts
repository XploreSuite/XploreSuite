// SPDX-License-Identifier: AGPL-3.0-only
// XploreSuite: the suite's one Settings, its section registry and the redirects of old addresses.
import { describe, expect, it } from 'vitest';
import {
  MAIL_SETTINGS_PAGES,
  SETTINGS_NAV,
  SETTINGS_SUB_PAGES,
  canonicalSettingsSegments,
  readSettingsSegments,
  resolveSettingsSegments,
  settingsRedirectPath,
  settingsSegmentsFor,
} from '@/lib/settings-routes';
import { buildSettingsPath, parseSettingsPath, parseSettingsSection } from '@/lib/deep-links';
import { SETTINGS_TAB_IDS } from '@/lib/settings-tabs';
import { SETTINGS_TAB_ICONS, SETTINGS_NAV_GROUPS } from '@/components/settings/settings-tab-icons';

const LOCALES = ['en', 'de', 'zh-TW'];

describe('section registry', () => {
  it('lists the sections in the owner order: you, then each app, then the rest', () => {
    expect(SETTINGS_NAV.map((g) => g.group)).toEqual(['you', 'apps', 'more']);
    expect(SETTINGS_NAV[0].entries).toEqual(['account', 'appearance', 'general', 'notifications', 'security']);
    const apps = SETTINGS_NAV[1].entries;
    expect(apps[0]).toBe('mail');
    expect(apps.filter((e) => e !== 'mail' && !SETTINGS_SUB_PAGES.has(e as never))).toEqual(['calendar', 'contacts', 'files', 'office']);
    expect(apps.slice(1, 1 + MAIL_SETTINGS_PAGES.length)).toEqual([...MAIL_SETTINGS_PAGES]);
  });

  it('places every page exactly once, and every page has an icon', () => {
    const placed = SETTINGS_NAV.flatMap((g) => g.entries).filter((e) => e !== 'mail');
    expect(new Set(placed).size).toBe(placed.length);
    expect([...placed].sort()).toEqual([...SETTINGS_TAB_IDS].sort());
    for (const tab of SETTINGS_TAB_IDS) expect(SETTINGS_TAB_ICONS[tab], tab).toBeTruthy();
  });

  it('gives the boot skeleton the same groups without the Mail heading row', () => {
    expect(SETTINGS_NAV_GROUPS.map((g) => g.group)).toEqual(['you', 'apps', 'more']);
    expect(SETTINGS_NAV_GROUPS[1].tabs).not.toContain('mail');
  });
});

describe('addresses', () => {
  it('builds app-neutral addresses: Mail pages under /settings/mail, Language & region at /settings/language', () => {
    expect(buildSettingsPath(null)).toBe('/settings');
    expect(buildSettingsPath('appearance')).toBe('/settings/appearance');
    expect(buildSettingsPath('general')).toBe('/settings/language');
    expect(buildSettingsPath('office')).toBe('/settings/office');
    expect(buildSettingsPath('reading')).toBe('/settings/mail/reading');
    expect(buildSettingsPath('composing', 'signatures')).toBe('/settings/mail/composing/signatures');
    expect(buildSettingsPath('notifications', 'push')).toBe('/settings/notifications/push');
    expect(buildSettingsPath('plugin-page:smime')).toBe('/settings/plugin-page%3Asmime');
    expect(settingsSegmentsFor('vacation')).toEqual(['mail', 'vacation']);
  });

  it('reads them back', () => {
    expect(parseSettingsPath(['language'])).toBe('general');
    expect(parseSettingsPath(['mail', 'reading', 'downloads'])).toBe('reading');
    expect(parseSettingsSection(['mail', 'reading', 'downloads'])).toBe('downloads');
    expect(parseSettingsPath(['mail'])).toBe('message_list');
    expect(parseSettingsSection(['appearance', 'theme'])).toBe('theme');
    expect(parseSettingsPath([])).toBeNull();
    expect(readSettingsSegments(['reading'])).toEqual({ tab: 'reading', section: null });
  });

  it('round-trips every page', () => {
    for (const tab of SETTINGS_TAB_IDS) {
      const segments = settingsSegmentsFor(tab, 'x');
      expect(resolveSettingsSegments(segments)).toEqual({ tab, section: 'x' });
      expect(canonicalSettingsSegments(segments), tab).toBeNull();
    }
  });
});

describe('redirects of old addresses', () => {
  it.each([
    // mail-era pages at the top level
    [['reading'], ['mail', 'reading']],
    [['message_list'], ['mail', 'message_list']],
    [['composing', 'signatures'], ['mail', 'composing', 'signatures']],
    [['filters'], ['mail', 'filters']],
    [['vacation'], ['mail', 'vacation']],
    [['organize', 'tags'], ['mail', 'organize', 'tags']],
    [['recovery'], ['mail', 'recovery']],
    // tabs folded into other pages, with the section they became
    [['email'], ['mail', 'reading']],
    [['templates'], ['mail', 'composing', 'templates']],
    [['folders'], ['mail', 'organize', 'folders']],
    [['keywords'], ['mail', 'organize', 'tags']],
    [['downloads'], ['mail', 'reading', 'downloads']],
    [['identities'], ['account', 'addresses']],
    [['themes'], ['appearance', 'theme']],
    [['layout'], ['appearance', 'layout']],
    [['language'], null],
    [['general'], ['language']],
    [['general', 'language'], ['language', 'language']],
    // sections that moved
    [['general', 'links'], ['mail', 'composing', 'links']],
    [['protocol_handlers'], ['mail', 'composing', 'links']],
    [['general', 'tour'], ['about', 'tour']],
    [['reading', 'images'], ['privacy', 'images']],
    [['backup', 'offline'], ['offline', 'offline']],
    [['general', 'app-lock'], ['privacy', 'app-lock']],
    // a mail address written with an old id
    [['mail', 'email'], ['mail', 'reading']],
    [['mail'], ['mail', 'message_list']],
  ])('%j -> %j', (from, to) => {
    expect(canonicalSettingsSegments(from)).toEqual(to);
  });

  it('leaves current, unknown and plugin addresses alone', () => {
    expect(canonicalSettingsSegments([])).toBeNull();
    expect(canonicalSettingsSegments(['appearance'])).toBeNull();
    expect(canonicalSettingsSegments(['mail', 'reading', 'downloads'])).toBeNull();
    expect(canonicalSettingsSegments(['nonsense'])).toBeNull();
    expect(canonicalSettingsSegments(['plugin:smime'])).toBeNull();
    expect(canonicalSettingsSegments(['plugin-page:smime'])).toBeNull();
  });

  it('builds the proxy redirect for every URL shape', () => {
    expect(settingsRedirectPath('/en/settings/reading', LOCALES)).toBe('/en/settings/mail/reading');
    expect(settingsRedirectPath('/de/settings/composing/signatures', LOCALES)).toBe('/de/settings/mail/composing/signatures');
    expect(settingsRedirectPath('/zh-TW/settings/general', LOCALES)).toBe('/zh-TW/settings/language');
    expect(settingsRedirectPath('/settings/templates', LOCALES)).toBe('/settings/mail/composing/templates');
    expect(settingsRedirectPath('/en/settings/mail/reading', LOCALES)).toBeNull();
    expect(settingsRedirectPath('/en/settings', LOCALES)).toBeNull();
    expect(settingsRedirectPath('/en/mail/settings', LOCALES)).toBeNull();
    expect(settingsRedirectPath('/en/settingsx/reading', LOCALES)).toBeNull();
    expect(settingsRedirectPath('/en/settings/%E0%A4', LOCALES)).toBeNull();
  });
});
