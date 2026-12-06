// SPDX-License-Identifier: AGPL-3.0-only
// The suite app a URL belongs to, as the shared shell decides it (brand/shell/xs-shell.js normPath and
// currentApp; keep the two in step): the web bundle's locale segment after its mount is dropped
// (/webmail/de/calendar -> /webmail/calendar), the console and the account pages served inside the
// webmail mount count as Admin and Account, first-run setup as Admin (the app's own /setup too), and the app whose href is the
// longest prefix of the path wins (/webmail/calendar over /webmail/). Query-only variants (Docs,
// Sheets, Slides: /webmail/files?office=docs) never match a path.

/** One app of the shell's tokens (brand/brand.json "apps", window.XploreSuiteShell.tokens.apps). */
export interface SuiteApp {
  id: string;
  label: string;
  /** Without one, an action rather than a place (the grid's extras). */
  href?: string;
}

/** The path as the shell compares it. */
export function normSuitePath(path: string): string {
  const p = path.replace(/^(\/(?:webmail|admin|account))\/[a-z]{2,3}(?:-[A-Za-z0-9]{2,8})?(?=\/|$)/, "$1");
  return p
    .replace(/^\/webmail\/(admin|account)(?=\/|$)/, "/$1")
    .replace(/^(?:\/webmail)?\/setup(?=\/|$)/, "/admin");
}

/**
 * The path inside the web app: the shell's normalising, then the webmail mount dropped
 * (/webmail/en/settings -> /settings). Lets a path with the mount and one without agree: a Lite page
 * is prerendered without its mount, and hydrates while the mount prefix is still unknown.
 */
export function appRelativePath(path: string): string {
  return normSuitePath(path).replace(/^\/webmail(?=\/|$)/, "") || "/";
}

/** The app `pathname` (the browser's full path, mount included) belongs to, or null. */
export function suiteAppForPath<A extends SuiteApp>(apps: readonly A[], pathname: string): A | null {
  const path = normSuitePath(pathname);
  let best: A | null = null;
  let bestLen = -1;
  for (const a of apps) {
    // a tile without an href (an action, not a place) is no page's app
    if (!a.href || a.href.includes("?")) continue;
    const p = a.href.replace(/\/$/, "");
    if ((path === p || path.startsWith(p + "/")) && p.length > bestLen) {
      best = a;
      bestLen = p.length;
    }
  }
  return best;
}
