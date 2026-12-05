import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { formatDate } from '../utils';
import { useSettingsStore } from '@/stores/settings-store';
import { useLocaleStore } from '@/stores/locale-store';

// mail-p2-10: on Wednesday Nov 4 at 10:40, a mail from Wednesday Oct 28 at
// 17:40 read "Wed 17:40", as if it came later today. The weekday names only
// the last six calendar days; older mail shows its date.

describe('formatDate weekday window', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-11-04T09:40:00Z')); // Wed 10:40 in Berlin
    useSettingsStore.setState({ dateFormat: 'smart', timeFormat: '24h', dateLocale: 'auto', timeZone: 'Europe/Berlin' });
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('gives a mail from the same weekday last week its date, not the weekday', () => {
    expect(formatDate(new Date('2026-10-28T16:40:00Z'))).toBe('Oct 28');
  });

  it('keeps the weekday for the last six calendar days', () => {
    expect(formatDate(new Date('2026-10-29T16:40:00Z'))).toBe('Thu 17:40');
    expect(formatDate(new Date('2026-11-02T22:40:00Z'))).toBe('Mon 23:40');
  });

  it('names yesterday rather than its weekday, in the UI language', () => {
    expect(formatDate(new Date('2026-11-03T22:40:00Z'))).toBe('Yesterday 23:40');
    // Yesterday in the display zone: 23:30 UTC on Nov 2 is already Nov 3 in Berlin.
    expect(formatDate(new Date('2026-11-02T23:30:00Z'))).toBe('Yesterday 00:30');
    // Today stays the time alone.
    expect(formatDate(new Date('2026-11-04T08:00:00Z'))).toBe('09:00');
  });

  it('takes the word for yesterday from Intl in other languages', () => {
    const expected = new Intl.RelativeTimeFormat('de', { numeric: 'auto' }).format(-1, 'day');
    const before = useLocaleStore.getState().locale;
    useLocaleStore.setState({ locale: 'de' } as never);
    try {
      const got = formatDate(new Date('2026-11-03T22:40:00Z'));
      expect(got.toLowerCase()).toBe(`${expected.toLowerCase()} 23:40`);
      expect(got.charAt(0)).toBe(got.charAt(0).toUpperCase());
    } finally {
      useLocaleStore.setState({ locale: before } as never);
    }
  });

  it('counts days in the display zone, not 24-hour periods', () => {
    // Late on Oct 28 in Berlin is less than seven 24-hour periods ago but
    // still last Wednesday.
    expect(formatDate(new Date('2026-10-28T22:30:00Z'))).toBe('Oct 28');
  });
});
