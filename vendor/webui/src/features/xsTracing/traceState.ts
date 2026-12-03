/*
 * SPDX-FileCopyrightText: 2026 XploreSuite contributors
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// State of the Live tracing page: connection, the bounded event list, pause buffering, server
// "lagged" counts. A pure reducer (no timers, no I/O); unit tested.

import { eventKey, type TraceEvent } from './types.ts';

/** The page keeps only the newest this many events (and buffers at most this many while paused). */
export const MAX_EVENTS = 1000;

/** Automatic reconnects after a dropped connection before the error is shown. */
export const MAX_RECONNECTS = 3;

export type Connection = 'idle' | 'connecting' | 'live' | 'ended' | 'error';

export type TraceErrorKind = 'tooMany' | 'forbidden' | 'badRequest' | 'otherNode' | 'network' | 'stalled' | 'server';

export interface TraceError {
  kind: TraceErrorKind;
  message: string;
  servingNode?: number | null;
}

export interface TraceState {
  connection: Connection;
  /** Reconnect attempt in progress (0 for the first connection). */
  attempt: number;
  paused: boolean;
  /** Oldest first, at most MAX_EVENTS. */
  events: TraceEvent[];
  /** Events received while paused, oldest first, at most MAX_EVENTS. */
  pending: TraceEvent[];
  /** All events received while paused (more than `pending` holds when it overflowed). */
  pendingCount: number;
  /** Events the server skipped because this client was too slow (sum of `lagged`). */
  serverDropped: number;
  /** Older events removed from the list to stay within MAX_EVENTS. */
  evicted: number;
  /** 'stopped' (by the user) or the server's end reason, when connection is 'ended'. */
  endReason: string | null;
  error: TraceError | null;
  /** The node the events come from, once known. */
  node: number | null;
}

export const INITIAL_TRACE_STATE: TraceState = {
  connection: 'idle',
  attempt: 0,
  paused: false,
  events: [],
  pending: [],
  pendingCount: 0,
  serverDropped: 0,
  evicted: 0,
  endReason: null,
  error: null,
  node: null,
};

export type TraceAction =
  | { type: 'connect'; attempt: number }
  | { type: 'open' }
  | { type: 'events'; events: readonly TraceEvent[] }
  | { type: 'lagged'; dropped: number }
  | { type: 'end'; reason: string }
  | { type: 'fail'; error: TraceError }
  | { type: 'stop' }
  | { type: 'pause' }
  | { type: 'resume' }
  | { type: 'clear' }
  | { type: 'recent'; events: readonly TraceEvent[]; node: number | null };

function compareEvents(a: TraceEvent, b: TraceEvent): number {
  return a.ts - b.ts || a.node - b.node || a.id - b.id;
}

/**
 * `existing` plus `incoming` without duplicates (same node and id), oldest first, keeping the
 * newest `max`. Returns the list and how many events were cut from its start.
 */
export function mergeEvents(
  existing: readonly TraceEvent[],
  incoming: readonly TraceEvent[],
  max: number = MAX_EVENTS,
): { events: TraceEvent[]; removed: number } {
  if (incoming.length === 0) return { events: existing as TraceEvent[], removed: 0 };
  const seen = new Set(existing.map(eventKey));
  const fresh: TraceEvent[] = [];
  for (const event of incoming) {
    const key = eventKey(event);
    if (seen.has(key)) continue;
    seen.add(key);
    fresh.push(event);
  }
  if (fresh.length === 0) return { events: existing as TraceEvent[], removed: 0 };
  let merged = [...existing, ...fresh];
  const last = existing[existing.length - 1];
  const inOrder =
    (!last || compareEvents(last, fresh[0]) <= 0) &&
    fresh.every((e, i) => i === 0 || compareEvents(fresh[i - 1], e) <= 0);
  if (!inOrder) merged = merged.sort(compareEvents);
  const removed = Math.max(0, merged.length - max);
  return { events: removed > 0 ? merged.slice(removed) : merged, removed };
}

function flushPending(state: TraceState): TraceState {
  if (state.pending.length === 0) return { ...state, paused: false, pendingCount: 0 };
  const { events, removed } = mergeEvents(state.events, state.pending);
  const lostWhilePaused = state.pendingCount - state.pending.length;
  return {
    ...state,
    paused: false,
    events,
    pending: [],
    pendingCount: 0,
    evicted: state.evicted + removed + Math.max(0, lostWhilePaused),
  };
}

export function traceReducer(state: TraceState, action: TraceAction): TraceState {
  switch (action.type) {
    case 'connect':
      return { ...state, connection: 'connecting', attempt: action.attempt, error: null, endReason: null };
    case 'open':
      return state.connection === 'connecting' ? { ...state, connection: 'live', attempt: 0 } : state;
    case 'events': {
      if (action.events.length === 0) return state;
      const node = state.node ?? action.events[action.events.length - 1].node;
      if (state.paused) {
        const shown = new Set(state.events.map(eventKey));
        const fresh = action.events.filter((event) => !shown.has(eventKey(event)));
        const { events: pending, removed } = mergeEvents(state.pending, fresh);
        const added = pending.length - state.pending.length + removed;
        return { ...state, node, pending, pendingCount: state.pendingCount + added };
      }
      const { events, removed } = mergeEvents(state.events, action.events);
      return { ...state, node, events, evicted: state.evicted + removed };
    }
    case 'lagged':
      return action.dropped > 0 ? { ...state, serverDropped: state.serverDropped + action.dropped } : state;
    case 'end':
      return { ...flushPending(state), connection: 'ended', endReason: action.reason, attempt: 0 };
    case 'stop':
      if (state.connection === 'idle' || state.connection === 'ended' || state.connection === 'error') {
        return state.paused ? flushPending(state) : state;
      }
      return { ...flushPending(state), connection: 'ended', endReason: 'stopped', attempt: 0 };
    case 'fail':
      return { ...flushPending(state), connection: 'error', error: action.error, attempt: 0 };
    case 'pause':
      return state.connection === 'live' || state.connection === 'connecting' ? { ...state, paused: true } : state;
    case 'resume':
      return state.paused ? flushPending(state) : state;
    case 'clear':
      return { ...state, events: [], pending: [], pendingCount: 0, serverDropped: 0, evicted: 0 };
    case 'recent': {
      const { events, removed } = mergeEvents(state.events, action.events);
      return { ...state, events, evicted: state.evicted + removed, node: state.node ?? action.node };
    }
  }
}
