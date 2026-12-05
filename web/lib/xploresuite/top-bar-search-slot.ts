// SPDX-License-Identifier: AGPL-3.0-only
"use client";
// The search slot in the suite's top bar (components/xploresuite/xs-top-bar.tsx): an empty element
// in the bar, sized like the mock's search field, that an app portals its own search into (mail:
// its field and filter panel). The bar registers the element here; apps read it with
// useTopBarSearchSlot(). null while the bar shows no slot: another app is open, or the window is
// phone-narrow (below the app's desk breakpoint, 37.5rem), where search stays in the app's header.
import { useSyncExternalStore } from "react";

let slot: HTMLElement | null = null;
const listeners = new Set<() => void>();

/** The bar's slot element, or null; called by the bar only. */
export function setTopBarSearchSlot(el: HTMLElement | null): void {
  if (el === slot) return;
  slot = el;
  for (const l of [...listeners]) l();
}

/** The current slot, outside React. */
export function getTopBarSearchSlot(): HTMLElement | null {
  return slot;
}

/** Called on every change of the slot; returns the unsubscribe. */
export function subscribeTopBarSearchSlot(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** The bar's search slot to portal into (createPortal(field, slot)), or null where there is none. */
export function useTopBarSearchSlot(): HTMLElement | null {
  return useSyncExternalStore(subscribeTopBarSearchSlot, getTopBarSearchSlot, () => null);
}
