// SPDX-License-Identifier: AGPL-3.0-only
// XploreSuite global Settings: Back to the app it was opened from, the number format, the per-app
// sharing notifications.
import { afterEach, describe, expect, it } from 'vitest';
import { settingsReturnTarget } from '@/components/settings/use-settings-return';
import { formatNumber, numberFormatSample, setNumberFormatPreference } from '@/lib/number-format';
import { formatFileSize } from '@/lib/utils';
import { shareNotificationWanted } from '@/components/layout/share-notification-toaster';

const origin = 'https://mail.example.in';

describe('Back from Settings', () => {
  it('goes back in history after a client-side move from another app', () => {
    expect(settingsReturnTarget({ documentUrl: `${origin}/webmail/en/calendar`, referrer: '', origin, historyLength: 3 }))
      .toEqual({ kind: 'history' });
  });

  it('returns to the same-origin page that opened Settings with a full load (console, office editor)', () => {
    expect(settingsReturnTarget({
      documentUrl: `${origin}/webmail/en/settings/appearance`,
      referrer: `${origin}/admin/management/accounts?x=1`,
      origin,
      historyLength: 2,
    })).toEqual({ kind: 'url', href: '/admin/management/accounts?x=1' });
  });

  it('never returns to Settings itself or to another site, and falls back to the start', () => {
    expect(settingsReturnTarget({ documentUrl: `${origin}/webmail/en/settings`, referrer: `${origin}/webmail/en/settings/account`, origin, historyLength: 2 }))
      .toEqual({ kind: 'home' });
    expect(settingsReturnTarget({ documentUrl: `${origin}/webmail/en/settings`, referrer: 'https://elsewhere.example/', origin, historyLength: 2 }))
      .toEqual({ kind: 'home' });
    expect(settingsReturnTarget({ documentUrl: null, referrer: '', origin, historyLength: 1 })).toEqual({ kind: 'home' });
  });
});

describe('number format', () => {
  afterEach(() => setNumberFormatPreference('auto'));

  it('keeps what apps wrote before while it is "auto"', () => {
    expect(formatNumber(1234.5)).toBe('1234.5');
    expect(formatFileSize(1536)).toBe('1.5 KB');
    expect(formatFileSize(12_345_678_901)).toBe('11 GB');
  });

  it('writes numbers in the chosen format, file sizes included', () => {
    setNumberFormatPreference('de-DE');
    expect(formatFileSize(1536)).toBe('1,5 KB');
    setNumberFormatPreference('en-IN');
    expect(formatNumber(1234567.5, { maximumFractionDigits: 1 })).toBe('12,34,567.5');
    expect(formatFileSize(500)).toBe('500 B');
  });

  it('shows a sample per format and ignores unknown values', () => {
    expect(numberFormatSample('en-IN', 'en')).toBe('12,34,567.89');
    expect(numberFormatSample('en-US', 'en')).toBe('1,234,567.89');
    expect(numberFormatSample('auto', 'en')).toBe('1,234,567.89');
    setNumberFormatPreference('xx-YY');
    expect(formatNumber(1.5)).toBe('1.5');
  });
});

describe('per-app sharing notifications', () => {
  it('honours the Contacts and Files switches and leaves Mail and Calendar to their own', () => {
    const off = { contactsShareNotifications: false, filesShareNotifications: false };
    expect(shareNotificationWanted({ objectType: 'AddressBook' }, off)).toBe(false);
    expect(shareNotificationWanted({ objectType: 'FileNode' }, off)).toBe(false);
    expect(shareNotificationWanted({ objectType: 'Mailbox' }, off)).toBe(true);
    expect(shareNotificationWanted({ objectType: 'Calendar' }, off)).toBe(true);
    expect(shareNotificationWanted({ objectType: 'FileNode' }, {})).toBe(true);
  });
});
