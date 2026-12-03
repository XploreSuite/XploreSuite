/*
 * SPDX-FileCopyrightText: 2026 XploreSuite contributors
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// Reads /api/xs/tracing/live with fetch() and a stream reader. EventSource cannot send the
// Authorization header, so the request goes through apiFetch (the console's own token handling, on the web session:
// refresh before expiry, one retry on 401) and the body is parsed by our SSE parser.

import { apiFetch, apiFetchJson } from '@admin/services/api';
import { ApiError, NetworkError, isAbortError } from '@admin/services/errors';
import { createSseParser } from './sseParser';
import { isTraceEvent, type RecentResponse, type TraceEvent } from './types';

/** The server sends a keepalive comment every 15 s; this long without any byte means stalled. */
export const IDLE_TIMEOUT_MS = 45_000;
export const LIVE_BACKFILL = 50;
export const RECENT_LIMIT = 200;

export class StreamStalledError extends Error {
  constructor() {
    super('No data from the server for too long');
    this.name = 'StreamStalledError';
  }
}

export interface TraceStreamHandlers {
  onOpen: () => void;
  onEvent: (event: TraceEvent) => void;
  onLagged: (dropped: number) => void;
}

/** How the stream finished without an error: the server's `end` message, or a plain close. */
export type StreamOutcome = { kind: 'end'; reason: string } | { kind: 'closed' };

function parseJson(data: string): unknown {
  try {
    return JSON.parse(data);
  } catch {
    return undefined;
  }
}

/**
 * Streams live trace events until the server ends or closes the stream. Throws ApiError for an
 * HTTP error status, StreamStalledError when nothing arrives for IDLE_TIMEOUT_MS, NetworkError
 * when the connection breaks, and the abort error when `signal` aborts.
 */
export async function streamTrace(
  query: string,
  signal: AbortSignal,
  handlers: TraceStreamHandlers,
): Promise<StreamOutcome> {
  const inner = new AbortController();
  const forwardAbort = () => inner.abort(signal.reason);
  if (signal.aborted) forwardAbort();
  else signal.addEventListener('abort', forwardAbort, { once: true });

  let stalled = false;
  let idleTimer: ReturnType<typeof setTimeout> | null = null;
  const armIdleTimer = () => {
    if (idleTimer !== null) clearTimeout(idleTimer);
    idleTimer = setTimeout(() => {
      stalled = true;
      inner.abort();
    }, IDLE_TIMEOUT_MS);
  };

  let outcome: StreamOutcome | null = null;
  const parser = createSseParser((message) => {
    if (outcome) return;
    const payload = parseJson(message.data);
    switch (message.event) {
      case 'trace':
        if (isTraceEvent(payload)) handlers.onEvent(payload);
        else console.warn('Discarding malformed trace event');
        break;
      case 'lagged': {
        const dropped = (payload as { dropped?: unknown } | undefined)?.dropped;
        handlers.onLagged(typeof dropped === 'number' && dropped > 0 ? dropped : 0);
        break;
      }
      case 'end': {
        const reason = (payload as { reason?: unknown } | undefined)?.reason;
        outcome = { kind: 'end', reason: typeof reason === 'string' && reason ? reason : 'unknown' };
        break;
      }
      default:
        break;
    }
  });

  try {
    armIdleTimer();
    const response = await apiFetch(`/api/xs/tracing/live?${query}`, {
      signal: inner.signal,
      headers: { Accept: 'text/event-stream' },
      cache: 'no-store',
    });
    if (!response.body) throw new NetworkError(new Error('The response has no body'));
    handlers.onOpen();
    armIdleTimer();
    const reader = response.body.pipeThrough(new TextDecoderStream()).getReader();
    try {
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        armIdleTimer();
        parser.push(value);
        if (outcome) break;
      }
    } finally {
      reader.cancel().catch(() => undefined);
    }
    parser.end();
    return outcome ?? { kind: 'closed' };
  } catch (err) {
    if (stalled) throw new StreamStalledError();
    if (signal.aborted || isAbortError(err)) throw err;
    if (err instanceof ApiError || err instanceof NetworkError) throw err;
    throw new NetworkError(err);
  } finally {
    if (idleTimer !== null) clearTimeout(idleTimer);
    signal.removeEventListener('abort', forwardAbort);
  }
}

export function fetchRecent(query: string, signal?: AbortSignal): Promise<RecentResponse> {
  return apiFetchJson<RecentResponse>(`/api/xs/tracing/recent?${query}`, { signal });
}
