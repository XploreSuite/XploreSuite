// SPDX-License-Identifier: AGPL-3.0-only
// Where a link in the suite bar goes when the page runs under a section mount of the Stalwart
// bundle (/admin, /account: the console under its own URLs). The bar's hrefs are the web app's
// routes ("/", "/settings", "/files?office=docs"); those live under the home mount (/webmail), in
// another document than a section mount's, so they must be full page loads to
// <home>/<locale><route>: a client-side transition across mounts lands on the error page.
// null: the page runs under the home mount, or isn't a mounted Lite bundle (the app's own router
// handles the route, admin and setup included).
import { getLiteHomeMount, getLiteMount, liteSectionOfMount } from "@/lib/lite";
import { mountedHref } from "@/lib/lite-mounted-href";

/** The full href for `route` from a page under `mount`, or null when the app's router takes it. */
export function crossMountHref(route: string, locale: string, mount: string | null, home: string | null): string | null {
  if (liteSectionOfMount(mount) === null) return null;
  if (!home || liteSectionOfMount(home) !== null) return null;
  return mountedHref(route, locale, home);
}

/** crossMountHref for this page's own mounts. */
export function crossMountHrefHere(route: string, locale: string): string | null {
  return crossMountHref(route, locale, getLiteMount(), getLiteHomeMount());
}
