// SPDX-License-Identifier: AGPL-3.0-only
//
// XploreSuite: the one Settings of the whole suite and its addresses.
//
// Settings is app-neutral: every app (mail, calendar, contacts, files, docs, sheets, slides, the
// admin console) opens the same page at /<locale>/settings/<section>. This module owns the URL
// shape in both directions, the order of the sections in the nav, and the mapping of every older
// address (the mail-era tab ids, the tabs folded into other pages, the sections that moved) to the
// current one. It is pure (no React, no window) so the server proxy, the pre-paint boot script
// and the settings page share it, and it is unit-tested on its own.
//
//   /settings                                  the page the user had open last
//   /settings/<section>[/<anchor>]             a top-level page (account, appearance, language, ...)
//   /settings/mail/<page>[/<anchor>]           one of Mail's pages (message_list, reading, ...)
//   /settings/plugin:<id>, plugin-page:<id>    a plugin's page (unchanged)
//
// Internal page ids stay what they were (`general`, `reading`, ...): plugins, the search index,
// the policy schema and the boot skeleton know them. Only their addresses change: `general` is
// "Language & region" at /settings/language, and Mail's pages sit under /settings/mail/.
import { LEGACY_TAB_MAP, MOVED_SECTIONS, SETTINGS_TAB_IDS } from '@/lib/settings-tabs';
import type { SettingsSearchTab } from '@/lib/settings-search';

type Tab = SettingsSearchTab;

/** Mail's pages, in nav order. Their addresses are /settings/mail/<id>. */
export const MAIL_SETTINGS_PAGES: readonly Tab[] = [
  'message_list', 'reading', 'composing', 'organize', 'filters', 'vacation', 'recovery',
];

/** The parent segment of Mail's pages. */
export const MAIL_SETTINGS_SEGMENT = 'mail';

/** A page whose address is not its id. */
const SLUG_BY_TAB: Partial<Record<Tab, string>> = { general: 'language' };
const TAB_BY_SLUG: Record<string, Tab> = Object.fromEntries(
  Object.entries(SLUG_BY_TAB).map(([tab, slug]) => [slug, tab as Tab]),
);

export type SettingsNavGroup = 'you' | 'apps' | 'more';

/**
 * The nav, in order (owner's order: Account, Appearance, Language & region, Notifications,
 * Security; then each app; then the rest). `children` are drawn indented under their entry;
 * `mail` is not a page of its own and opens its first child.
 */
export const SETTINGS_NAV: readonly { group: SettingsNavGroup; entries: readonly (Tab | 'mail')[] }[] = [
  { group: 'you', entries: ['account', 'appearance', 'general', 'notifications', 'security'] },
  { group: 'apps', entries: ['mail', ...MAIL_SETTINGS_PAGES, 'calendar', 'contacts', 'files', 'files_sync', 'office'] },
  {
    group: 'more',
    entries: ['privacy', 'sharing', 'accessibility', 'desktop', 'offline', 'addons', 'backup', 'troubleshooting', 'about'],
  },
];

/** Pages drawn indented under the entry before them (Mail's pages, Files on this computer). */
export const SETTINGS_SUB_PAGES: ReadonlySet<Tab> = new Set<Tab>([...MAIL_SETTINGS_PAGES, 'files_sync']);

const KNOWN = new Set<string>(SETTINGS_TAB_IDS);

export function isMailSettingsPage(tab: string): boolean {
  return (MAIL_SETTINGS_PAGES as readonly string[]).includes(tab);
}

function isPluginTab(tab: string): boolean {
  return tab.startsWith('plugin:') || tab.startsWith('plugin-page:');
}

/** The URL segments of a page (and a section of it): ['mail', 'reading', 'signatures']. */
export function settingsSegmentsFor(tab: string | null | undefined, section?: string | null): string[] {
  if (!tab) return [];
  const head = isMailSettingsPage(tab)
    ? [MAIL_SETTINGS_SEGMENT, tab]
    : [SLUG_BY_TAB[tab as Tab] ?? tab];
  return section ? [...head, section] : head;
}

export interface SettingsTarget {
  /** The page id (an internal id, a plugin id, or an unknown id the page decides about). */
  tab: string | null;
  /** The section of the page (its anchor), if the address names one. */
  section: string | null;
}

/**
 * Reads an address's segments (decoded) as written, without migrating legacy ids:
 * ['mail', 'reading', 'x'] -> reading/x, ['language'] -> general, ['reading'] -> reading.
 */
export function readSettingsSegments(segments: readonly string[]): SettingsTarget {
  const [first, second, third] = segments;
  if (!first) return { tab: null, section: null };
  if (first === MAIL_SETTINGS_SEGMENT) {
    // /settings/mail opens Mail's first page; /settings/mail/<legacy id> is read like /settings/<legacy id>.
    if (!second) return { tab: MAIL_SETTINGS_PAGES[0], section: null };
    return { tab: second, section: third ?? null };
  }
  return { tab: TAB_BY_SLUG[first] ?? first, section: second ?? null };
}

/**
 * Where on the current pages a legacy tab's settings sit, so an old link lands on that section
 * rather than at the top of the page (the tabs folded into other pages, LEGACY_TAB_MAP).
 */
export const LEGACY_SECTION_MAP: Record<string, string> = {
  layout: 'layout',
  themes: 'theme',
  content_senders: 'images',
  identities: 'addresses',
  language: 'language',
  protocol_handlers: 'links',
  templates: 'templates',
  folders: 'folders',
  keywords: 'tags',
  downloads: 'downloads',
  sidebar_apps: 'sidebar-apps',
  plugins: 'plugins',
  about_data: 'backup',
  debug: 'debug',
};

/**
 * Migrates a page id (and section) to where it is now: a legacy tab to the page and section that
 * hold it, a section that moved (MOVED_SECTIONS) to its page. An explicit section wins over the
 * legacy one.
 */
export function migrateSettingsTarget(raw: string, section: string | null = null): { tab: string; section: string | null } {
  const tab = raw in LEGACY_TAB_MAP ? LEGACY_TAB_MAP[raw] : raw;
  const target = section ?? (raw in LEGACY_SECTION_MAP ? LEGACY_SECTION_MAP[raw] : null);
  const moved = target ? MOVED_SECTIONS[`${tab}/${target}`] : undefined;
  return moved ? { tab: moved.tab, section: moved.section } : { tab, section: target };
}

/** The current page and section an address names (legacy ids and moved sections migrated). */
export function resolveSettingsSegments(segments: readonly string[]): SettingsTarget {
  const read = readSettingsSegments(segments);
  if (!read.tab) return read;
  if (isPluginTab(read.tab)) return read;
  return migrateSettingsTarget(read.tab, read.section);
}

/**
 * The canonical segments for an address, or null when it already is canonical or names nothing
 * this build knows (an unknown page is left for the settings page to fall back from; a plugin
 * page is kept as it is). Used for the redirect of old addresses (proxy.ts on the server, the
 * settings page in the static build).
 */
export function canonicalSettingsSegments(segments: readonly string[]): string[] | null {
  const clean = segments.filter((s) => s !== '');
  if (clean.length === 0) return null;
  const { tab, section } = resolveSettingsSegments(clean);
  if (!tab || isPluginTab(tab) || !KNOWN.has(tab)) return null;
  const canonical = settingsSegmentsFor(tab, section);
  const same = canonical.length === clean.length && canonical.every((s, i) => s === clean[i]);
  return same ? null : canonical;
}

/**
 * The redirect target of a request path (without the base path) that names an old settings
 * address, or null. Handles `/settings/...` and `/<locale>/settings/...`; segments are compared
 * decoded and written back encoded. The proxy answers 308 with it.
 */
export function settingsRedirectPath(pathname: string, locales: readonly string[]): string | null {
  const parts = pathname.split('/').filter(Boolean);
  const localePart = parts.length > 0 && locales.includes(parts[0]) ? parts[0] : null;
  const rest = localePart ? parts.slice(1) : parts;
  if (rest[0] !== 'settings') return null;
  let segments: string[];
  try {
    segments = rest.slice(1).map((s) => decodeURIComponent(s));
  } catch {
    return null;
  }
  const canonical = canonicalSettingsSegments(segments);
  if (!canonical) return null;
  const prefix = localePart ? `/${localePart}` : '';
  return `${prefix}/settings/${canonical.map((s) => encodeURIComponent(s)).join('/')}`;
}
