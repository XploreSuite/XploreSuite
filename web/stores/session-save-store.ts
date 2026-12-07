import { create } from 'zustand';
import { onLiteTokenLoadSlow } from '@/lib/auth/lite-tokens';

export { afterActiveTime } from '@/lib/active-time';

/**
 * Where saving a Lite sign-in's session in this browser stands, for the
 * notice that shows while it is slow or after it failed (SessionSaveNotice).
 *
 *   saving  the tokens are being stored (sealed in web storage);
 *   slow    still saving after SESSION_SAVE_SLOW_MS of time the page actually
 *           ran: the save keeps going, the notice offers Try again;
 *   failed  the browser's storage answered with an error: the session lasts
 *           while this page is open, the notice offers Try again;
 *   saved / idle  nothing to show.
 *
 * Separately, `loadSlow`: a page load has waited SESSION_SAVE_SLOW_MS of
 * page time for the browser's storage to hand back the stored sign-in. The
 * page keeps loading (never the sign-in form on time alone); the notice says
 * "Still loading your sign-in" and offers Try again.
 *
 * Saving never gives up on time alone: on a starved device (a busy or slow
 * CPU) storage can take seconds and still succeed, and a late success always
 * counts (lib/auth/lite-tokens.ts).
 */
export type SessionSaveState = 'idle' | 'saving' | 'slow' | 'failed' | 'saved';

/** How long a save may take, in time the page ran, before the notice shows. */
export const SESSION_SAVE_SLOW_MS = 10_000;

interface SessionSaveStore {
  slot: number | null;
  state: SessionSaveState;
  loadSlow: boolean;
  /** A save of `slot` started (a sign-in, or Try again). */
  begin: (slot: number) => void;
  markSlow: (slot: number) => void;
  markSaved: (slot: number) => void;
  markFailed: (slot: number) => void;
}

const savedWaiters = new Map<number, Array<() => void>>();

export const useSessionSaveStore = create<SessionSaveStore>()((set, get) => ({
  slot: null,
  state: 'idle',
  loadSlow: false,
  begin: (slot) => set({ slot, state: 'saving' }),
  markSlow: (slot) => {
    if (get().slot === slot && get().state === 'saving') set({ state: 'slow' });
  },
  markSaved: (slot) => {
    if (get().slot === slot) set({ state: 'saved' });
    const waiters = savedWaiters.get(slot) ?? [];
    savedWaiters.delete(slot);
    waiters.forEach((resolve) => resolve());
  },
  markFailed: (slot) => {
    if (get().slot === slot) set({ state: 'failed' });
  },
}));

/** Resolves once a save of `slot` succeeds: the sign-in's own, or a Try again. */
export function whenSessionSaved(slot: number): Promise<void> {
  return new Promise((resolve) => {
    const list = savedWaiters.get(slot) ?? [];
    list.push(resolve);
    savedWaiters.set(slot, list);
  });
}

onLiteTokenLoadSlow((slow) => useSessionSaveStore.setState({ loadSlow: slow }));

/** Tests only. */
export function resetSessionSaveForTests(): void {
  savedWaiters.clear();
  useSessionSaveStore.setState({ slot: null, state: 'idle', loadSlow: false });
}
