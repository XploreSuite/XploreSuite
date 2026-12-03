// SPDX-License-Identifier: AGPL-3.0-only
//
// XploreSuite: the admin console's router. The console used to bring its own
// react-router (createBrowserRouter under the WebUI's <base href>); it now
// lives inside the one Next.js web app, so this module gives the console the
// small part of the react-router API it uses, on top of the browser history:
//
//   useNavigate, useLocation, useParams (`section` + `*`), useSearchParams,
//   Link, NavLink, Navigate, useBlocker (+ the Blocker type)
//
// Paths the console passes around stay "admin-relative" (`/Management/principals`),
// exactly as under react-router's `basename`. The router knows the console's
// base (where it is mounted: `/webmail/en/admin`, `/admin/en`, ...) and maps
// between the two. Navigation is `history.pushState` / `replaceState`: the
// Next app router keeps its own state in step with native history calls, so
// no route fetch happens in the static export, and the shared XploreSuite bar
// follows them too.
//
// Unsaved changes: `useBlocker` holds any in-app navigation (links, navigate(),
// Back / Forward) while its predicate says so, until `proceed()` or `reset()`.
// Leaving the page (reload, other apps) is the `beforeunload` prompt of
// components/forms/useUnsavedChangesGuard.ts.
'use client';

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type AnchorHTMLAttributes,
  type MouseEvent,
  type ReactNode,
  type Ref,
} from 'react';

// ---------------------------------------------------------------------------
// Types (the react-router shapes the console relies on)
// ---------------------------------------------------------------------------

export interface Location {
  /** Admin-relative path, always starting with `/`. */
  pathname: string;
  search: string;
  hash: string;
  state: unknown;
  key: string;
}

export type To = string;

export interface NavigateOptions {
  replace?: boolean;
  state?: unknown;
}

export interface NavigateFunction {
  (to: To, options?: NavigateOptions): void;
  (delta: number): void;
}

export type HistoryAction = 'PUSH' | 'REPLACE' | 'POP';

export interface BlockerFunctionArgs {
  currentLocation: Location;
  nextLocation: Location;
  historyAction: HistoryAction;
}

export type BlockerFunction = (args: BlockerFunctionArgs) => boolean;

export type Blocker =
  | { state: 'unblocked'; reset: undefined; proceed: undefined; location: undefined }
  | { state: 'blocked'; reset: () => void; proceed: () => void; location: Location }
  | { state: 'proceeding'; reset: undefined; proceed: undefined; location: Location };

// ---------------------------------------------------------------------------
// Base path
// ---------------------------------------------------------------------------

/** Where the console is mounted, e.g. `/webmail/en/admin` or `/admin/en` ('' = site root). */
let currentBase = '';

const HISTORY_STATE_KEY = '__xsAdmin';
const HISTORY_INDEX_KEY = '__xsAdminIdx';

function normalizeBase(base: string): string {
  return base.replace(/\/+$/, '');
}

/** Sets the console's base path (done by AdminRouter; exported for tests). */
export function setRouterBase(base: string): void {
  currentBase = normalizeBase(base);
  notify();
}

export function getRouterBase(): string {
  return currentBase;
}

/**
 * The admin-relative path of a browser pathname, or null when the pathname
 * is not below `base`.
 */
export function stripBase(pathname: string, base: string = currentBase): string | null {
  const b = normalizeBase(base);
  if (!b) return pathname.startsWith('/') ? pathname : `/${pathname}`;
  if (pathname === b) return '/';
  if (pathname.startsWith(`${b}/`)) return pathname.slice(b.length) || '/';
  return null;
}

function splitPath(path: string): { pathname: string; search: string; hash: string } {
  let rest = path;
  let hash = '';
  const hashAt = rest.indexOf('#');
  if (hashAt !== -1) {
    hash = rest.slice(hashAt);
    rest = rest.slice(0, hashAt);
  }
  let search = '';
  const searchAt = rest.indexOf('?');
  if (searchAt !== -1) {
    search = rest.slice(searchAt);
    rest = rest.slice(0, searchAt);
  }
  return { pathname: rest, search: search === '?' ? '' : search, hash: hash === '#' ? '' : hash };
}

/** Resolves `.`/`..` segments of an absolute path. */
function normalizePathname(pathname: string): string {
  const out: string[] = [];
  for (const part of pathname.split('/')) {
    if (part === '' || part === '.') continue;
    if (part === '..') out.pop();
    else out.push(part);
  }
  const joined = `/${out.join('/')}`;
  return pathname.endsWith('/') && joined !== '/' ? `${joined}/` : joined;
}

/** Whether `to` leaves the console's address space (another app, another site). */
export function isExternalTo(to: string): boolean {
  return /^[a-z][a-z0-9+.-]*:/i.test(to) || to.startsWith('//');
}

/**
 * An admin path (`/Management/principals?x=1`, `new`, `../x`, `?page=2`)
 * resolved against `from` (the current admin location), as react-router
 * resolves `to` against the current route.
 */
export function resolveAdminPath(to: string, from: Pick<Location, 'pathname' | 'search'>): string {
  const parts = splitPath(to);
  if (to.startsWith('/')) return `${normalizePathname(parts.pathname)}${parts.search}${parts.hash}`;
  if (parts.pathname === '') {
    // Query and/or hash only: same page.
    const search = to.startsWith('#') ? from.search : parts.search;
    return `${from.pathname}${search}${parts.hash}`;
  }
  const dir = from.pathname.endsWith('/') ? from.pathname : `${from.pathname}/`;
  return `${normalizePathname(`${dir}${parts.pathname}`)}${parts.search}${parts.hash}`;
}

/** The browser URL (path + query + hash) for an admin path. */
export function adminHref(to: string, from?: Pick<Location, 'pathname' | 'search'>, base: string = currentBase): string {
  if (isExternalTo(to)) return to;
  const resolved = resolveAdminPath(to, from ?? readLocation());
  // `${base}/` for the console's root keeps the trailing slash every prerendered Lite shell has.
  return `${normalizeBase(base)}${resolved}`;
}

// ---------------------------------------------------------------------------
// Location store
// ---------------------------------------------------------------------------

const listeners = new Set<() => void>();
let cachedHref: string | null = null;
let cachedBase: string | null = null;
let cachedLocation: Location = { pathname: '/', search: '', hash: '', state: null, key: 'default' };

function notify(): void {
  for (const listener of [...listeners]) listener();
}

function historyState(): Record<string, unknown> | null {
  if (typeof window === 'undefined') return null;
  const state = window.history.state as unknown;
  return state && typeof state === 'object' ? (state as Record<string, unknown>) : null;
}

function historyIndex(): number {
  const value = historyState()?.[HISTORY_INDEX_KEY];
  return typeof value === 'number' && Number.isFinite(value) ? value : 0;
}

function readLocation(): Location {
  if (typeof window === 'undefined') return cachedLocation;
  const { pathname, search, hash, href } = window.location;
  if (href === cachedHref && cachedBase === currentBase) return cachedLocation;
  cachedHref = href;
  cachedBase = currentBase;
  const state = historyState();
  cachedLocation = {
    pathname: stripBase(pathname) ?? pathname,
    search,
    hash,
    state: state?.[HISTORY_STATE_KEY] ?? null,
    key: `${historyIndex()}:${pathname}${search}${hash}`,
  };
  return cachedLocation;
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

const serverLocation = (): Location => cachedLocation;

// ---------------------------------------------------------------------------
// Blockers
// ---------------------------------------------------------------------------

interface BlockerEntry {
  shouldBlock: () => BlockerFunction | boolean;
  onBlocked: (pending: PendingNavigation) => void;
}

interface PendingNavigation {
  location: Location;
  action: HistoryAction;
  run: () => void;
}

const blockers = new Set<BlockerEntry>();

function locationFromHref(href: string, state: unknown): Location {
  const parts = splitPath(href);
  return {
    pathname: stripBase(parts.pathname) ?? parts.pathname,
    search: parts.search,
    hash: parts.hash,
    state,
    key: 'next',
  };
}

/** The first blocker that holds this navigation, if any. */
function findBlocker(next: Location, action: HistoryAction): BlockerEntry | null {
  const current = readLocation();
  for (const entry of blockers) {
    const rule = entry.shouldBlock();
    const blocked =
      typeof rule === 'function' ? rule({ currentLocation: current, nextLocation: next, historyAction: action }) : rule;
    if (blocked) return entry;
  }
  return null;
}

/** Runs `pending` now, or hands it to the blocker that holds it. */
function guarded(pending: PendingNavigation): void {
  const blocker = findBlocker(pending.location, pending.action);
  if (blocker) blocker.onBlocked(pending);
  else pending.run();
}

// ---------------------------------------------------------------------------
// History
// ---------------------------------------------------------------------------

function pushOrReplace(href: string, options: NavigateOptions = {}): void {
  if (typeof window === 'undefined') return;
  const current = `${window.location.pathname}${window.location.search}${window.location.hash}`;
  const replace = options.replace === true || (href === current && options.state === undefined);
  const index = replace ? historyIndex() : historyIndex() + 1;
  const state = { [HISTORY_STATE_KEY]: options.state ?? null, [HISTORY_INDEX_KEY]: index };
  try {
    if (replace) window.history.replaceState(state, '', href);
    else window.history.pushState(state, '', href);
  } catch {
    // A browser that refuses the history call (sandboxed frame, quota): load the page instead.
    window.location.assign(href);
    return;
  }
  notify();
}

/** Back / Forward the console started itself, after a blocker let it through. */
let expectedPop: number | null = null;
/** A POP that undoes a blocked Back / Forward: not reported to anyone. */
let undoingPop = false;
let lastIndex = 0;

function onPopState(): void {
  const index = historyIndex();
  if (undoingPop) {
    undoingPop = false;
    lastIndex = index;
    return;
  }
  const delta = index - lastIndex;
  if (expectedPop !== null) {
    expectedPop = null;
    lastIndex = index;
    notify();
    return;
  }
  const next = readLocationUncached();
  const blocker = delta !== 0 ? findBlocker(next, 'POP') : null;
  if (blocker) {
    // The browser already moved: go back where we were, then ask.
    undoingPop = true;
    window.history.go(-delta);
    blocker.onBlocked({
      location: next,
      action: 'POP',
      run: () => {
        expectedPop = delta;
        window.history.go(delta);
      },
    });
    return;
  }
  lastIndex = index;
  notify();
}

function readLocationUncached(): Location {
  cachedHref = null;
  return readLocation();
}

let popListening = 0;
function startPopListener(): () => void {
  if (typeof window === 'undefined') return () => {};
  if (popListening === 0) {
    lastIndex = historyIndex();
    window.addEventListener('popstate', onPopState);
  }
  popListening += 1;
  return () => {
    popListening -= 1;
    if (popListening === 0) window.removeEventListener('popstate', onPopState);
  };
}

/** Navigates the console (blockers apply). Exported for non-React callers. */
export function navigateTo(to: To | number, options: NavigateOptions = {}): void {
  if (typeof window === 'undefined') return;
  if (typeof to === 'number') {
    if (to === 0) return;
    guarded({
      // The target of a relative history move is unknown until it happens.
      location: { ...readLocation(), key: 'pop' },
      action: 'POP',
      run: () => {
        expectedPop = to;
        window.history.go(to);
      },
    });
    return;
  }
  if (isExternalTo(to)) {
    guarded({
      location: locationFromHref(to, null),
      action: options.replace ? 'REPLACE' : 'PUSH',
      run: () => (options.replace ? window.location.replace(to) : window.location.assign(to)),
    });
    return;
  }
  const href = adminHref(to, readLocation());
  guarded({
    location: locationFromHref(href, options.state ?? null),
    action: options.replace ? 'REPLACE' : 'PUSH',
    run: () => pushOrReplace(href, options),
  });
}

// ---------------------------------------------------------------------------
// React API
// ---------------------------------------------------------------------------

/**
 * Mounts the console's router at `base`. Everything that uses the hooks below
 * renders inside it.
 */
export function AdminRouter({ base, children }: { base: string; children: ReactNode }) {
  const normalized = normalizeBase(base);
  // Set during render so the first render of the children already sees it.
  if (currentBase !== normalized) {
    currentBase = normalized;
    cachedHref = null;
  }
  useEffect(() => startPopListener(), []);
  useEffect(() => {
    notify();
  }, [normalized]);
  return <>{children}</>;
}

export function useLocation(): Location {
  return useSyncExternalStore(subscribe, readLocation, serverLocation);
}

export function useNavigate(): NavigateFunction {
  return useCallback(((to: To | number, options?: NavigateOptions) => navigateTo(to, options)) as NavigateFunction, []);
}

/**
 * The console's one route is `/:section/*`: `section` is the first segment of
 * the admin path, `*` the rest (both decoded once, as react-router does).
 */
export function parseAdminParams(pathname: string): { section?: string; '*'?: string } {
  const parts = pathname.split('/').filter((part) => part.length > 0);
  if (parts.length === 0) return {};
  const decode = (value: string) => {
    try {
      return decodeURIComponent(value);
    } catch {
      return value;
    }
  };
  return { section: decode(parts[0]), '*': parts.slice(1).map(decode).join('/') };
}

export function useParams<T extends Record<string, string | undefined> = { section?: string; '*'?: string }>(): T {
  const { pathname } = useLocation();
  return useMemo(() => parseAdminParams(pathname) as T, [pathname]);
}

export type SearchParamsInit = URLSearchParams | string | Record<string, string | string[]> | [string, string][];

function toSearchParams(init: SearchParamsInit): URLSearchParams {
  if (init instanceof URLSearchParams) return new URLSearchParams(init);
  if (typeof init === 'string' || Array.isArray(init)) return new URLSearchParams(init);
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(init)) {
    if (Array.isArray(value)) for (const v of value) params.append(key, v);
    else params.append(key, value);
  }
  return params;
}

export type SetURLSearchParams = (
  next: SearchParamsInit | ((prev: URLSearchParams) => SearchParamsInit),
  options?: NavigateOptions,
) => void;

export function useSearchParams(): [URLSearchParams, SetURLSearchParams] {
  const location = useLocation();
  const searchParams = useMemo(() => new URLSearchParams(location.search), [location.search]);
  const setSearchParams = useCallback<SetURLSearchParams>((next, options) => {
    const current = readLocation();
    const value = typeof next === 'function' ? next(new URLSearchParams(current.search)) : next;
    const query = toSearchParams(value).toString();
    navigateTo(`${current.pathname}${query ? `?${query}` : ''}`, options);
  }, []);
  return [searchParams, setSearchParams];
}

function isPlainLeftClick(event: MouseEvent<HTMLAnchorElement>, target: string | undefined): boolean {
  return (
    event.button === 0 &&
    (!target || target === '_self') &&
    !event.metaKey &&
    !event.altKey &&
    !event.ctrlKey &&
    !event.shiftKey
  );
}

export interface LinkProps extends Omit<AnchorHTMLAttributes<HTMLAnchorElement>, 'href'> {
  to: To;
  replace?: boolean;
  state?: unknown;
  ref?: Ref<HTMLAnchorElement>;
}

export function Link({ to, replace, state, onClick, target, ref, ...rest }: LinkProps) {
  const location = useLocation();
  const href = adminHref(to, location);
  return (
    <a
      {...rest}
      ref={ref}
      href={href}
      target={target}
      onClick={(event) => {
        onClick?.(event);
        if (event.defaultPrevented || !isPlainLeftClick(event, target)) return;
        event.preventDefault();
        navigateTo(to, { replace, state });
      }}
    />
  );
}

export interface NavLinkRenderProps {
  isActive: boolean;
  isPending: boolean;
}

export interface NavLinkProps extends Omit<LinkProps, 'className' | 'style' | 'children'> {
  /** Active only on an exact match (not on paths below `to`). */
  end?: boolean;
  caseSensitive?: boolean;
  className?: string | ((props: NavLinkRenderProps) => string | undefined);
  style?: LinkProps['style'] | ((props: NavLinkRenderProps) => LinkProps['style']);
  children?: ReactNode | ((props: NavLinkRenderProps) => ReactNode);
}

/** Whether an admin location matches a NavLink target. */
export function isNavLinkActive(
  to: string,
  location: Pick<Location, 'pathname' | 'search'>,
  { end = false, caseSensitive = false } = {},
): boolean {
  let target = splitPath(resolveAdminPath(to, location)).pathname.replace(/\/+$/, '') || '/';
  let current = location.pathname.replace(/\/+$/, '') || '/';
  if (!caseSensitive) {
    target = target.toLowerCase();
    current = current.toLowerCase();
  }
  if (current === target) return true;
  if (end) return false;
  return target === '/' ? false : current.startsWith(`${target}/`);
}

export function NavLink({ to, end, caseSensitive, className, style, children, ...rest }: NavLinkProps) {
  const location = useLocation();
  const isActive = isNavLinkActive(to, location, { end, caseSensitive });
  const props: NavLinkRenderProps = { isActive, isPending: false };
  const resolvedClass =
    typeof className === 'function' ? className(props) : [className, isActive ? 'active' : null].filter(Boolean).join(' ') || undefined;
  return (
    <Link
      {...rest}
      to={to}
      aria-current={isActive ? 'page' : undefined}
      className={resolvedClass}
      style={typeof style === 'function' ? style(props) : style}
    >
      {typeof children === 'function' ? children(props) : children}
    </Link>
  );
}

/** Navigates once, after render (react-router's <Navigate>). */
export function Navigate({ to, replace, state }: { to: To; replace?: boolean; state?: unknown }) {
  const done = useRef(false);
  useEffect(() => {
    if (done.current) return;
    done.current = true;
    navigateTo(to, { replace, state });
  }, [to, replace, state]);
  return null;
}

const UNBLOCKED: Blocker = { state: 'unblocked', reset: undefined, proceed: undefined, location: undefined };

/**
 * Holds in-app navigation while `shouldBlock` (a boolean or a predicate run
 * at navigation time) says so. While held, `state` is 'blocked'; `proceed()`
 * carries the navigation out, `reset()` drops it.
 */
export function useBlocker(shouldBlock: boolean | BlockerFunction): Blocker {
  const [blocker, setBlocker] = useState<Blocker>(UNBLOCKED);
  const latest = useRef(shouldBlock);
  useEffect(() => {
    latest.current = shouldBlock;
  });

  useEffect(() => {
    const entry: BlockerEntry = {
      shouldBlock: () => latest.current,
      onBlocked: (pending) => {
        setBlocker({
          state: 'blocked',
          location: pending.location,
          reset: () => setBlocker(UNBLOCKED),
          proceed: () => {
            setBlocker({ state: 'proceeding', location: pending.location, reset: undefined, proceed: undefined });
            // Let this navigation through even though the predicate still holds.
            blockers.delete(entry);
            try {
              pending.run();
            } finally {
              blockers.add(entry);
              setBlocker(UNBLOCKED);
            }
          },
        });
      },
    };
    blockers.add(entry);
    return () => {
      blockers.delete(entry);
    };
  }, []);

  return blocker;
}
