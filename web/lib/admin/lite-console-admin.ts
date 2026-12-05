// SPDX-License-Identifier: AGPL-3.0-only
"use client";
// Lite: whether the signed-in account may open the admin console (useStalwartAdmin in Lite; the
// server build asks /api/admin/auth instead). The Lite console (web/admin) has no gate of its own:
// ProtectedRoute only wants a bearer token, then AdminPanel shows the layouts the account's
// permissions reach (data/session.ts initializeSession: /api/account and /api/schema). This asks
// the same two calls, with the console's own code, and counts the account an admin when the console
// would show it a management layout, or its first-run setup wizard:
//   1. GET /api/account. A refusal (403), an error or no permissions: not an admin (one small call).
//      On Stalwart 1.0 every account has permissions (a plain one about 260, its own data's), so
//      step 2 runs for every account; the schema is content-addressed and immutable (GET
//      /api/schema redirects to /api/schema/<hash>), so the browser fetches it once per version.
//   2. Only with permissions, at idle: GET /api/schema, then the console's rule over the layouts
//      the permissions reach (visibleLayouts), less the account's own layout: Stalwart's schema has
//      one ("Account": its password, app passwords, passkeys, mailboxes, calendars, mail rules,
//      ...) that every account sees, an admin or not. It is told by what it holds, not by its name:
//      the layout linking the most of the console's PERSONAL_ONLY_OBJECTS (x:AccountPassword ...;
//      instance A's Account links all six, Management and Settings none). An admin is shown a link
//      in another layout (Management, Settings) that is not itself a personal-only object (an admin
//      layout that also links, say, x:AccountPassword still counts by its other links), or the
//      first-run setup wizard (decideSetup).
// The console's modules are imported when the check runs, so the web bundle carries none of them.
// One answer per account for the session (memory and sessionStorage); forgotten on sign-out and
// when the account changes. Pending, failed or refused: not an admin (nothing shown, nothing then
// taken away).
import { useEffect, useState } from "react";
import { IS_LITE } from "@/lib/lite";
import { useAuthStore } from "@/stores/auth-store";

const STORAGE_KEY = "xs-lite-console-admin";

export interface LiteConsoleAdminDeps {
  /** GET /api/account with the session's bearer token (the console's fetchAccountInfo). */
  fetchAccountInfo: () => Promise<{ permissions?: unknown }>;
  /** GET /api/schema (the console's fetchSchema). */
  fetchSchema: () => Promise<unknown>;
  /** The console's rule over the schema and the permissions (consoleWouldShowAdmin). */
  wouldShowAdmin: (schema: unknown, permissions: string[]) => boolean;
  /** Resolves when the browser is idle. */
  idle: () => Promise<void>;
}

/** Resolves at the browser's next idle moment (at most `timeout` ms later), or after a short delay without requestIdleCallback. */
export function whenIdle(timeout = 3000): Promise<void> {
  return new Promise((resolve) => {
    const w = window as Window & { requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number };
    if (typeof w.requestIdleCallback === "function") w.requestIdleCallback(() => resolve(), { timeout });
    else setTimeout(resolve, 200);
  });
}

/** The two steps above. Never throws: any failure is "not an admin". */
export async function checkLiteConsoleAdmin(deps: LiteConsoleAdminDeps): Promise<boolean> {
  let permissions: string[];
  try {
    const info = await deps.fetchAccountInfo();
    permissions = Array.isArray(info?.permissions) ? info.permissions.filter((p): p is string => typeof p === "string") : [];
  } catch {
    return false;
  }
  if (permissions.length === 0) return false;
  await deps.idle();
  try {
    return deps.wouldShowAdmin(await deps.fetchSchema(), permissions);
  } catch {
    return false;
  }
}

/** Every view a layout links, in its containers too. */
type LayoutEntry = { link: { viewName: string } } | { container: { items: LayoutEntry[] } } | { type: "link"; viewName: string } | { type: "container"; items: LayoutEntry[] };
function layoutLinks(items: readonly unknown[]): string[] {
  const out: string[] = [];
  for (const raw of items as LayoutEntry[]) {
    if ("link" in raw) out.push(raw.link.viewName);
    else if ("container" in raw) out.push(...layoutLinks(raw.container.items));
    else if (raw.type === "link") out.push(raw.viewName);
    else if (raw.type === "container") out.push(...layoutLinks(raw.items));
  }
  return out;
}

/** The console's own code, loaded on first use. */
export async function consoleDeps(): Promise<LiteConsoleAdminDeps> {
  const [client, layout, perms, setup, nav, resolver] = await Promise.all([
    import("@admin/services/jmap/client"),
    import("@admin/lib/layout"),
    import("@admin/lib/permissions"),
    import("@admin/lib/setupRoute"),
    import("@admin/features/xsDashboard/xsNavigation"),
    import("@admin/lib/schemaResolver"),
  ]);
  type Schema = Parameters<typeof layout.visibleLayouts>[0];
  type Layout = Schema["layouts"][number];
  return {
    fetchAccountInfo: () => client.fetchAccountInfo(),
    fetchSchema: () => client.fetchSchema(),
    idle: () => whenIdle(),
    wouldShowAdmin: (raw, permissions) => {
      // as the console stores it (data/session.ts): with the XploreSuite links
      const schema = nav.withXsNavigation(raw as Schema);
      const checkers = perms.createPermissionCheckers(permissions);
      const visible = layout.visibleLayouts(schema, checkers.canGet, checkers.hasPermission);
      const prefixOf = (name: string) => resolver.resolveObject(schema, name)?.permissionPrefix;
      const personalPrefixes = new Set(perms.PERSONAL_ONLY_OBJECTS.map(prefixOf).filter((p): p is string => !!p));
      const isPersonal = (viewName: string) => personalPrefixes.has(prefixOf(viewName) ?? "");
      const links = (l: Layout) => layoutLinks(l.items);
      const personalCount = (l: Layout) => links(l).filter(isPersonal).length;
      // the account's own layout: the one linking the most personal-only objects (none: no such layout)
      const own = schema.layouts.reduce<Layout | null>((best, l) => (personalCount(l) > (best ? personalCount(best) : 0) ? l : best), null);
      const adminLink = (l: Layout) =>
        links(l).some((v) => !isPersonal(v) && layout.isLinkVisible(schema, v, checkers.canGet, checkers.hasPermission));
      if (visible.some((l) => l !== own && adminLink(l))) return true;
      const canViewBootstrap = perms.canAccessView(schema, "x:Bootstrap", "Get", checkers);
      return setup.decideSetup({ schemaLoaded: true, canViewBootstrap, visibleLayoutCount: visible.length }) === "wizard";
    },
  };
}

// ---------------------------------------------------------------------------
// One answer per account for the session
// ---------------------------------------------------------------------------

let memo: { key: string; admin: boolean } | null = null;
let inflight: { key: string; promise: Promise<boolean> } | null = null;

function readStored(key: string): boolean | null {
  if (memo?.key === key) return memo.admin;
  try {
    const stored = JSON.parse(sessionStorage.getItem(STORAGE_KEY) || "null") as { key?: unknown; admin?: unknown } | null;
    if (stored && stored.key === key && typeof stored.admin === "boolean") {
      memo = { key, admin: stored.admin };
      return stored.admin;
    }
  } catch {
    /* corrupt or blocked: ask again */
  }
  return null;
}

function store(key: string, admin: boolean): void {
  memo = { key, admin };
  try {
    sessionStorage.setItem(STORAGE_KEY, JSON.stringify({ key, admin }));
  } catch {
    /* storage blocked: the memory copy still holds for this page */
  }
}

/** Forgets the answer (sign-out, another account). */
export function clearLiteConsoleAdmin(): void {
  memo = null;
  inflight = null;
  try {
    sessionStorage.removeItem(STORAGE_KEY);
  } catch {
    /* blocked: nothing kept there */
  }
}

/** The answer for `key`: the kept one, else one check (shared by every caller meanwhile). */
export function liteConsoleAdmin(key: string, deps?: () => Promise<LiteConsoleAdminDeps>): Promise<boolean> {
  const known = readStored(key);
  if (known !== null) return Promise.resolve(known);
  if (inflight?.key === key) return inflight.promise;
  const promise = (deps ?? consoleDeps)()
    .then(checkLiteConsoleAdmin, () => false)
    .then((admin) => {
      // the account changed or signed out meanwhile: this answer is not kept
      if (inflight?.key === key) {
        inflight = null;
        store(key, admin);
      }
      return admin;
    });
  inflight = { key, promise };
  return promise;
}

// Signing out forgets the answer, whichever page is open then (the sign-in page has no rail).
if (IS_LITE && typeof window !== "undefined") {
  let wasSignedIn = useAuthStore.getState().isAuthenticated;
  useAuthStore.subscribe((s) => {
    if (wasSignedIn && !s.isAuthenticated) clearLiteConsoleAdmin();
    wasSignedIn = s.isAuthenticated;
  });
}

/** The account the check is for: the open login, once it has its bearer token (the console's ProtectedRoute wants one). */
function accountKey(s: { isAuthenticated: boolean; accessToken: string | null; activeAccountId: string | null; username: string | null }): string | null {
  if (!s.isAuthenticated || !s.accessToken) return null;
  // the username first: it is there from the start, while activeAccountId comes later in a restore,
  // and a key that changes mid-session dropped the answer and asked again
  return s.username || s.activeAccountId || null;
}

/** Whether the open Lite login may open the admin console; false while asking. Always false outside Lite. */
export function useLiteConsoleAdmin(deps?: () => Promise<LiteConsoleAdminDeps>): boolean {
  const key = useAuthStore((s) => (IS_LITE ? accountKey(s) : null));
  const signedIn = useAuthStore((s) => s.isAuthenticated);
  const [answer, setAnswer] = useState<{ key: string; admin: boolean } | null>(() => {
    if (!key) return null;
    const known = readStored(key);
    return known === null ? null : { key, admin: known };
  });

  useEffect(() => {
    if (!IS_LITE) return;
    if (!signedIn) {
      clearLiteConsoleAdmin();
      return;
    }
    if (!key) return;
    // another account than the one kept: its answer goes
    if (memo && memo.key !== key) clearLiteConsoleAdmin();
    let current = true;
    void liteConsoleAdmin(key, deps).then((admin) => {
      if (current) setAnswer({ key, admin });
    });
    return () => {
      current = false;
    };
    // deps is a test seam, fixed for a component's life
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, signedIn]);

  return !!key && answer?.key === key && answer.admin;
}
