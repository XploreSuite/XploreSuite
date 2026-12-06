// SPDX-License-Identifier: AGPL-3.0-only
"use client";
// The page's own handlers for the extras in the suite bar's app grid (components/xploresuite/
// suite-extra-apps.tsx): a custom sidebar app opens inside the page (hooks/use-sidebar-apps.ts, one
// state per app page), "Add app" opens the page's sidebar-apps dialog. The page hands them to its
// navigation (MvTopBar, NavigationRail), which registers them here; the suite bar, rendered by the
// layout above every page, reads them. null: no page has registered (signed out, the console).
import { useEffect, useSyncExternalStore } from "react";

export interface TopBarAppHandlers {
  /** Opens a sidebar app inside the page. */
  onInlineApp?: (appId: string, url: string, name: string) => void;
  /** Closes the sidebar app open inside the page. */
  onCloseInlineApp?: () => void;
  /** Opens the sidebar-apps dialog ("Add app"). */
  onManageApps?: () => void;
  /** The sidebar app open inside the page, if any. */
  activeAppId?: string | null;
}

// Every mounted registrant, newest last; the newest is read. A stack, so one that unmounts never
// drops another's (the rail and Mountain View's bar may both be mounted for a moment).
let stack: TopBarAppHandlers[] = [];
const listeners = new Set<() => void>();

export function getTopBarAppHandlers(): TopBarAppHandlers | null {
  return stack.length > 0 ? stack[stack.length - 1] : null;
}

function emit(): void {
  for (const l of listeners) l();
}

/** Adds `handlers` on top; the returned function takes them off again. */
export function pushTopBarAppHandlers(handlers: TopBarAppHandlers): () => void {
  stack = [...stack, handlers];
  emit();
  return () => {
    const before = stack.length;
    stack = stack.filter((h) => h !== handlers);
    if (stack.length !== before) emit();
  };
}

export function subscribeTopBarAppHandlers(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** The registered handlers (null on the server and before a page registers). */
export function useTopBarAppHandlers(): TopBarAppHandlers | null {
  return useSyncExternalStore(subscribeTopBarAppHandlers, getTopBarAppHandlers, () => null);
}

/** Registers the page's handlers while the caller is mounted (the newest registrant is read). A
 *  caller the page gave no handlers (the phone tab bar's rail beside Mountain View's bar) registers
 *  nothing, so it never hides the page's real ones. */
export function useRegisterTopBarAppHandlers({ onInlineApp, onCloseInlineApp, onManageApps, activeAppId }: TopBarAppHandlers): void {
  useEffect(() => {
    if (!onInlineApp && !onCloseInlineApp && !onManageApps) return;
    return pushTopBarAppHandlers({ onInlineApp, onCloseInlineApp, onManageApps, activeAppId: activeAppId ?? null });
  }, [onInlineApp, onCloseInlineApp, onManageApps, activeAppId]);
}
