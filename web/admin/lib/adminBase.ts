// SPDX-License-Identifier: AGPL-3.0-only
//
// XploreSuite: where the console is mounted in the one web app, i.e. the base
// its router (lib/router.tsx) maps admin paths onto.
//
//   /webmail/en/admin/...    home mount: the console is the `admin` route
//   /webmail/en/account/...  same console, account mode
//   /admin/en/...            section mount (the bundle mounted at /admin):
//   /account/en/...          the console's own clean URLs
//   /en/admin/...            static hosts, `next dev`, the server build
import { liteSectionOfMount } from '@/lib/lite';

export type AdminMode = 'admin' | 'account' | 'setup';

export interface AdminBaseInput {
  /** The Stalwart mount the page was booted under (getLiteMount()), or null. */
  mount: string | null;
  /** The app's path prefix (getPathPrefix(): the home mount, NEXT_PUBLIC_BASE_PATH or ''). */
  prefix: string;
  locale: string;
  mode: AdminMode;
}

const trim = (path: string) => path.replace(/\/+$/, '');

/** The console's base for the page at `pathname`. */
export function resolveAdminBase(pathname: string, { mount, prefix, locale, mode }: AdminBaseInput): string {
  if (liteSectionOfMount(mount) !== null) {
    return mode === 'setup' ? `${trim(mount!)}/${locale}/setup` : `${trim(mount!)}/${locale}`;
  }
  // The route's own segment after the locale, wherever the deployment put the app.
  const segments = pathname.split('/').filter(Boolean);
  for (let i = 0; i < segments.length - 1; i++) {
    if (segments[i] === locale && segments[i + 1] === mode) return `/${segments.slice(0, i + 2).join('/')}`;
  }
  return `${trim(prefix)}/${locale}/${mode}`;
}

/** Where the admin console's start page is, seen from the setup page (or any page of the app). */
export function adminConsoleHref({ mount, prefix, locale }: Omit<AdminBaseInput, 'mode'>): string {
  if (liteSectionOfMount(mount) !== null) return `${trim(mount!)}/${locale}/`;
  return `${trim(prefix)}/${locale}/admin/`;
}

/** The section label the shared XploreSuite bar shows. */
export function sectionLabelFor(mode: AdminMode): string {
  if (mode === 'account') return 'Account';
  if (mode === 'setup') return 'Setup';
  return 'Admin';
}
