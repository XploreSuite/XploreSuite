// SPDX-License-Identifier: AGPL-3.0-only
//
// The i18next-shaped API the admin console calls, running on next-intl.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, render, renderHook, screen } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import type { ReactNode } from 'react';
import i18n, {
  AdminIntlBridge,
  icuValues,
  interpolateDefault,
  translate,
  useTranslation,
  type TFunction,
} from '@admin/i18n';

// The real next-intl (vitest.setup.ts mocks it for the web app's tests).
vi.unmock('next-intl');

const page = { common: { ok: 'OK' } };

function Bridged({ locale = 'en', children }: { locale?: string; children: ReactNode }) {
  return (
    <NextIntlClientProvider locale={locale} messages={page}>
      <AdminIntlBridge>{children}</AdminIntlBridge>
    </NextIntlClientProvider>
  );
}

function hookT(locale = 'en'): TFunction {
  const { result } = renderHook(() => useTranslation(), { wrapper: ({ children }) => <Bridged locale={locale}>{children}</Bridged> });
  return result.current.t;
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe('useTranslation() under AdminIntlBridge', () => {
  it('t(key) gives the catalog message', () => {
    expect(hookT()('errorBoundary.title')).toBe('Something went wrong');
  });

  it('t(key, default) prefers the catalog over the default', () => {
    expect(hookT()('bootstrap.welcome', 'Welcome to Stalwart')).toBe('Welcome to XploreSuite');
  });

  it('t(key, default, values) fills the placeholders', () => {
    expect(hookT()('form.maxLengthIs', 'Maximum length is {{max}}.', { max: 64 })).toBe('Maximum length is 64.');
  });

  it('t(key, {defaultValue, ...values}) fills the placeholders', () => {
    expect(hookT()('actions.executing', { defaultValue: 'Executing {{label}}...', label: 'Purge' })).toBe('Executing Purge...');
  });

  it('a plural key with count picks the branch for 0, 1 and many', () => {
    const t = hookT();
    expect(t('deliveryTrace.attemptCount', '{{count}} attempts', { count: 1 })).toBe('1 attempt');
    expect(t('deliveryTrace.attemptCount', '{{count}} attempts', { count: 0 })).toBe('0 attempts');
    expect(t('deliveryTrace.attemptCount', '{{count}} attempts', { count: 5 })).toBe('5 attempts');
  });

  it("t('k_one' / 'k_other', ..., {count}) uses the folded plural message", () => {
    const t = hookT();
    expect(t('list.bulkSuccessDelete_one', '{{count}} item deleted successfully.', { count: 1 })).toBe('1 item deleted successfully.');
    expect(t('list.bulkSuccessDelete_other', '{{count}} items deleted successfully.', { count: 4 })).toBe('4 items deleted successfully.');
  });

  it('defaultValue_one/_other calls work with spread values', () => {
    const t = hookT();
    const opts = { keywords: '"urgent"', count: 1, defaultValue_one: 'x', defaultValue_other: 'y' };
    expect(t('mailRules.summary.action.addKeywords', opts)).toBe('add the keyword "urgent"');
    expect(t('mailRules.summary.action.addKeywords', { ...opts, count: 2, keywords: 'a, b' })).toBe('add the keywords a, b');
  });

  it('prints numbers as i18next did (no grouping), but counts as numbers', () => {
    const t = hookT();
    expect(t('form.maxValueIs', 'Maximum value is {{max}}.', { max: 65535 })).toBe('Maximum value is 65535.');
  });

  it('a missing value prints empty, never the raw key', () => {
    expect(hookT()('form.maxLengthIs', 'Maximum length is {{max}}.')).toBe('Maximum length is .');
  });

  it('does not change the options object it was given', () => {
    const opts = { defaultValue: 'x' };
    hookT()('list.bulkSuccessDelete_one', opts);
    expect(opts).toEqual({ defaultValue: 'x' });
  });

  it('exposes the page locale as i18n.language', () => {
    const { result } = renderHook(() => useTranslation(), { wrapper: ({ children }) => <Bridged locale="de">{children}</Bridged> });
    expect(result.current.i18n.language).toBe('de');
    // German has no admin catalog yet: English under it.
    expect(result.current.t('errorBoundary.tryAgain')).toBe('Try Again');
  });

  it('keeps the page catalog for the web app components inside the console', () => {
    function Both() {
      const { t } = useTranslation();
      return <span>{t('errorBoundary.tryAgain')}</span>;
    }
    render(<Bridged><Both /></Bridged>);
    expect(screen.getByText('Try Again')).toBeInTheDocument();
  });
});

describe('a key the catalog lacks', () => {
  it('gives the interpolated default and warns once in development', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const t = hookT();
    expect(t('nope.missingOne', 'Hello {{name}}', { name: 'Ann' })).toBe('Hello Ann');
    expect(t('nope.missingOne', 'Hello {{name}}', { name: 'Bo' })).toBe('Hello Bo');
    expect(warn).toHaveBeenCalledTimes(1);
  });

  it('picks the plural default for count', () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const t = hookT();
    const opts = { defaultValue_one: 'one {{count}}', defaultValue_other: 'many {{count}}', defaultValue_zero: 'none' };
    expect(t('nope.plural', { ...opts, count: 1 })).toBe('one 1');
    expect(t('nope.plural', { ...opts, count: 7 })).toBe('many 7');
    expect(t('nope.plural', { ...opts, count: 0 })).toBe('none');
  });

  it('without a default is empty, not the raw key', () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    expect(hookT()('nope.noDefault')).toBe('');
    // A group of messages is not a message.
    expect(hookT()('errorBoundary', 'fallback')).toBe('fallback');
  });

  it('a message that does not format falls back to the default', () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const messages = { broken: '{count, plural, one {x}' };
    const format = () => {
      throw new Error('bad');
    };
    expect(translate(messages, format, 'en', 'broken', 'Default {{n}}', { n: 2 })).toBe('Default 2');
  });
});

describe('i18n.t outside React', () => {
  it('works before any bridge is mounted (English)', () => {
    expect(i18n.t('jmapErrors.unexpected', 'Unexpected error ({{type}}).', { type: 'boom' })).toBe('Unexpected error (boom).');
    expect(i18n.t.bind(i18n)('list.bulkFailDelete_one', 'x', { count: 1 })).toBe('Failed to delete 1 item.');
  });

  it('follows the locale of the mounted bridge', () => {
    render(<Bridged locale="fr"><span /></Bridged>);
    expect(i18n.language).toBe('fr');
    act(() => {
      render(<Bridged locale="en"><span /></Bridged>);
    });
    expect(i18n.language).toBe('en');
    expect(i18n.t('field.endOfDay', 'End of day')).toBe('End of day');
  });
});

describe('useTranslation() without the bridge', () => {
  it('still translates (on its own translator)', () => {
    const { result } = renderHook(() => useTranslation(), {
      wrapper: ({ children }) => <NextIntlClientProvider locale="en" messages={page}>{children}</NextIntlClientProvider>,
    });
    expect(result.current.t('errorBoundary.title')).toBe('Something went wrong');
  });
});

describe('helpers', () => {
  it('icuValues stringifies, fills missing arguments and keeps plural arguments numeric', () => {
    // (Branch bodies like {x} read as arguments too: an unused extra value is harmless.)
    const values = icuValues('{a} {b} {count, plural, one {x} other {y}}', { a: 5, defaultValue: 'd', count: '3' });
    expect(values).toMatchObject({ a: '5', b: '', count: 3 });
    expect(values).not.toHaveProperty('defaultValue');
    expect(icuValues('{n, plural, other {#}}', {})).toEqual({ n: 0 });
    expect(icuValues('{kind, select, a {A} other {B}}', { kind: 'a' })).toMatchObject({ kind: 'a' });
  });

  it('interpolateDefault fills i18next placeholders', () => {
    expect(interpolateDefault('{{a}} and {{ b }} and {{c}}', { a: 1, b: 'two' })).toBe('1 and two and ');
  });
});
