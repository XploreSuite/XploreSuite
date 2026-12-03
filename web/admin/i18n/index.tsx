// SPDX-License-Identifier: AGPL-3.0-only
'use client';

/**
 * XploreSuite: the admin console's translations, on the web app's next-intl.
 *
 * The console was written against i18next (`useTranslation()`, `i18n.t`); this
 * keeps that API so its ~700 call sites stay as upstream wrote them, and runs it
 * on next-intl instead: one i18n system, one locale (the web app's, RTL and all).
 *
 *   - Messages: namespace "admin", generated into web/locales/en/admin.json
 *     (tools/brand_targets/_admin_messages.py, run by tools/apply-brand.py) from
 *     upstream's i18n/en.json and the defaults written in the source, as ICU.
 *   - <AdminIntlBridge> (mounted once around the console, under the web app's
 *     IntlProvider) lays that namespace over the page's catalog and feeds the
 *     translator `i18n.t` uses outside React.
 *   - Call shapes: t(key), t(key, default), t(key, default, values),
 *     t(key, {defaultValue, defaultValue_one, ..., count, ...values}), and
 *     t('k_one' | 'k_other', ..., {count}) for a plural key group (the catalog
 *     holds it as one ICU plural message "k").
 *   - A key the catalog lacks gives its default, interpolated; never the raw key,
 *     never a thrown error (empty without a default). Logged once in development.
 */

import { useMemo, type ReactNode } from 'react';
import { createTranslator, NextIntlClientProvider, useLocale, useMessages, useTranslations } from 'next-intl';
import english from '@/locales/en/admin.json';

type Messages = Record<string, unknown>;
type Values = Record<string, unknown>;

/** i18next's option object: defaults, count and interpolation values together. */
export interface TOptions {
  defaultValue?: string;
  count?: number;
  [name: string]: unknown;
}

/** The translate function, in the call shapes the console uses. */
export interface TFunction {
  (key: string, options?: TOptions): string;
  (key: string, defaultValue: string, options?: TOptions): string;
}

export const NAMESPACE = 'admin';

const PLURAL_KEY = /^(.*)_(zero|one|two|few|many|other)$/;
/** i18next interpolation in a default written in the source: {{name}}. */
const I18NEXT_PLACEHOLDER = /\{\{\s*([A-Za-z_$][\w$]*)\s*\}\}/g;
/** The arguments of an ICU message, and those that pick a plural/select branch. */
const ICU_ARGUMENT = /\{\s*([A-Za-z_$][\w$]*)\s*([,}])/g;
const ICU_BRANCHING = /\{\s*([A-Za-z_$][\w$]*)\s*,\s*(plural|selectordinal|select)\s*,/g;
/** i18next options that are not interpolation values. */
const NOT_VALUES = new Set(['defaultValue', 'ns', 'lng', 'lngs', 'fallbackLng', 'returnObjects', 'returnDetails', 'joinArrays', 'interpolation', 'context', 'keySeparator', 'nsSeparator', 'postProcess']);

/**
 * Per-locale admin catalogs, merged over English. Only English exists; a
 * translation goes in web/locales/<locale>/admin.json with a line here.
 */
export const ADMIN_LOCALE_MESSAGES: Record<string, Messages> = {
  en: english as Messages,
};

/** The admin namespace for `locale`: its own strings over English. */
export function adminMessages(locale: string): Messages {
  const own = ADMIN_LOCALE_MESSAGES[locale] ?? ADMIN_LOCALE_MESSAGES[locale.split('-')[0]];
  return own && own !== ADMIN_LOCALE_MESSAGES.en ? deepMerge(ADMIN_LOCALE_MESSAGES.en, own) : ADMIN_LOCALE_MESSAGES.en;
}

function deepMerge(base: Messages, over: Messages): Messages {
  const out: Messages = { ...base };
  for (const [k, v] of Object.entries(over)) {
    const b = out[k];
    out[k] = b && v && typeof b === 'object' && typeof v === 'object' ? deepMerge(b as Messages, v as Messages) : v;
  }
  return out;
}

/** The message at a dotted key, if it is one (not a group of messages). */
export function lookup(messages: Messages | undefined, key: string): string | undefined {
  let node: unknown = messages;
  for (const part of key.split('.')) {
    if (!node || typeof node !== 'object') return undefined;
    node = (node as Messages)[part];
  }
  return typeof node === 'string' ? node : undefined;
}

const warned = new Set<string>();
function warnMissing(key: string): void {
  if (process.env.NODE_ENV === 'production' || warned.has(key)) return;
  warned.add(key);
  console.warn(`[admin i18n] no message "${NAMESPACE}.${key}"; showing its default (run tools/apply-brand.py)`);
}

function toNumber(value: unknown): number {
  const n = typeof value === 'number' ? value : Number(value);
  return Number.isFinite(n) ? n : 0;
}

function asText(value: unknown): string {
  if (value === null || value === undefined) return '';
  if (value instanceof Date) return value.toLocaleString();
  return String(value);
}

/**
 * The values for an ICU message, the way i18next would have printed them:
 * every argument as text (a number stays as written, a missing one is empty),
 * except a plural/select argument, which ICU needs as a number or a word.
 */
export function icuValues(message: string, values: Values): Values {
  const out: Values = {};
  for (const [name, value] of Object.entries(values)) {
    if (!NOT_VALUES.has(name) && !name.startsWith('defaultValue_')) out[name] = asText(value);
  }
  for (const m of message.matchAll(ICU_ARGUMENT)) {
    if (!(m[1] in out)) out[m[1]] = '';
  }
  for (const m of message.matchAll(ICU_BRANCHING)) {
    out[m[1]] = m[2] === 'select' ? asText(values[m[1]]) : toNumber(values[m[1]]);
  }
  return out;
}

/** A default written in the source (i18next syntax), filled in. */
export function interpolateDefault(text: string, values: Values): string {
  return text.replace(I18NEXT_PLACEHOLDER, (_, name: string) => asText(values[name]));
}

/** The default for a missing key: the plural form for `count` if the call gave forms. */
function pickDefault(locale: string, defaultValue: string | undefined, options: Values): string | undefined {
  if (options.count !== undefined) {
    const count = toNumber(options.count);
    let form: string = 'other';
    try {
      form = new Intl.PluralRules(locale).select(count);
    } catch {
      // an unknown locale tag: English rules below
      form = count === 1 ? 'one' : 'other';
    }
    const forms = [count === 0 ? 'defaultValue_zero' : '', `defaultValue_${form}`, 'defaultValue_other'];
    for (const name of forms) {
      if (name && typeof options[name] === 'string') return options[name] as string;
    }
  }
  return defaultValue;
}

type Format = (key: string, values: Values) => string;

/**
 * next-intl's translator, as a Format: next-intl reports a message it can't
 * render to onError and returns its path ("admin.key") instead, which is
 * turned into a throw here so the caller's default is shown.
 */
function formatWith(tr: (key: never, values: never) => unknown): Format {
  return (key, values) => {
    const out = tr(key as never, values as never);
    if (typeof out !== 'string' || out === `${NAMESPACE}.${key}`) throw new Error(`cannot format ${key}`);
    return out;
  };
}

/**
 * One i18next-style call against an ICU catalog. `format` renders a key of the
 * catalog (next-intl's translator).
 */
export function translate(
  messages: Messages | undefined,
  format: Format,
  locale: string,
  key: string,
  second?: string | TOptions,
  third?: TOptions,
): string {
  const defaultValue = typeof second === 'string' ? second : second?.defaultValue;
  const options: Values = { ...((typeof second === 'string' ? third : second) ?? {}) };

  let name = key;
  let message = lookup(messages, key);
  if (message === undefined) {
    // t('k_one', ..., {count}): the catalog folds k_one/k_other into the plural message k.
    const plural = PLURAL_KEY.exec(key);
    const base = plural ? lookup(messages, plural[1]) : undefined;
    if (plural && base !== undefined) {
      name = plural[1];
      message = base;
      if (options.count === undefined) {
        const implied = { zero: 0, one: 1, two: 2 }[plural[2] as 'zero' | 'one' | 'two'];
        if (implied !== undefined) options.count = implied;
      }
    }
  }
  if (message !== undefined) {
    try {
      return format(name, icuValues(message, options));
    } catch {
      // A message that does not format (a broken translation): its default below.
    }
  }
  warnMissing(key);
  const text = pickDefault(locale, defaultValue, options);
  return text === undefined ? '' : interpolateDefault(text, options);
}

function makeT(messages: Messages | undefined, format: Format, locale: string): TFunction {
  return ((key: string, second?: string | TOptions, third?: TOptions) =>
    translate(messages, format, locale, key, second, third)) as TFunction;
}

// --- outside React: i18n.t ---

function standalone(locale: string, messages: Messages): TFunction {
  const tr = createTranslator({ locale, messages: { [NAMESPACE]: messages }, namespace: NAMESPACE });
  return makeT(messages, formatWith(tr as never), locale);
}

// Made on first use, so importing a module that uses i18n.t costs nothing.
let current: { locale: string; t: TFunction | null } = { locale: 'en', t: null };

/** The translator `i18n.t` uses; AdminIntlBridge keeps it on the page's locale. */
function setCurrent(locale: string): void {
  if (current.locale !== locale) current = { locale, t: null };
}

function currentT(): TFunction {
  return (current.t ??= standalone(current.locale, adminMessages(current.locale)));
}

/** For code outside React (error texts, formatters): the page's locale once the bridge is up, English before. */
const i18n = {
  t: ((key: string, second?: string | TOptions, third?: TOptions) => currentT()(key, second as string, third)) as TFunction,
  get language(): string {
    return current.locale;
  },
};

export default i18n;

// --- React ---

/**
 * Wraps the admin console: adds the "admin" namespace to the page's next-intl
 * catalog (the web app's IntlProvider must be above it) and points `i18n.t` at
 * the page's locale.
 */
export function AdminIntlBridge({ children }: { children: ReactNode }) {
  const locale = useLocale();
  const page = useMessages() as Messages;
  const admin = useMemo(() => adminMessages(locale), [locale]);
  const messages = useMemo(() => ({ ...page, [NAMESPACE]: admin }), [page, admin]);
  // On the client only: the server renders many requests (and locales) at once.
  if (typeof window !== 'undefined') setCurrent(locale);
  return (
    <NextIntlClientProvider locale={locale} messages={messages}>
      {children}
    </NextIntlClientProvider>
  );
}

/**
 * i18next's hook, on next-intl: `t` for the "admin" namespace and the page's locale. An
 * i18next namespace argument (the ops pages pass "xs") is accepted and ignored: their strings
 * are folded into the one admin catalog.
 */
// eslint-disable-next-line @typescript-eslint/no-unused-vars
export function useTranslation(_namespace?: string): { t: TFunction; i18n: { t: TFunction; language: string } } {
  const locale = useLocale();
  const page = useMessages() as Messages;
  const tr = useTranslations(NAMESPACE);
  const bridged = page[NAMESPACE] as Messages | undefined;
  return useMemo(() => {
    // Without the bridge above, the namespace isn't in the page's catalog: translate on our own.
    const t = bridged
      ? makeT(bridged, formatWith(tr as never), locale)
      : standalone(locale, adminMessages(locale));
    return { t, i18n: { t, language: locale } };
  }, [bridged, tr, locale]);
}
