/*
 * SPDX-FileCopyrightText: 2026 XploreSuite contributors
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { useCallback, useEffect, useReducer, useRef, useState } from 'react';
import i18n from '@admin/i18n';
import { errorMessage } from '@admin/lib/jmapErrors';
import { ApiError, NetworkError, isAbortError } from '@admin/services/errors';
import { backoffDelay, DEFAULT_RETRY_POLICY } from '@admin/services/sse';
import { XS_NS } from '@admin/features/xsDashboard/xsI18n';
import { filterQuery, type TraceFilters } from './filters';
import { fetchRecent, LIVE_BACKFILL, RECENT_LIMIT, StreamStalledError, streamTrace } from './liveStream';
import { INITIAL_TRACE_STATE, MAX_RECONNECTS, traceReducer, type TraceError } from './traceState';
import { isTraceEvent, type TraceEvent } from './types';

/** Incoming events are added to the list in batches, at most this often. */
const FLUSH_MS = 200;

function classify(err: unknown): { error: TraceError; retryable: boolean } {
  const t = (key: string, options?: Record<string, unknown>) => i18n.t(key, { ns: XS_NS, ...options });
  if (err instanceof StreamStalledError) {
    return { error: { kind: 'stalled', message: t('xsTrace.error.stalled') }, retryable: true };
  }
  if (err instanceof ApiError) {
    switch (err.status) {
      case 429:
        return { error: { kind: 'tooMany', message: t('xsTrace.error.tooMany') }, retryable: false };
      case 403:
        return { error: { kind: 'forbidden', message: t('xsTrace.error.forbidden') }, retryable: false };
      case 400:
        return { error: { kind: 'badRequest', message: errorMessage(err) }, retryable: false };
      case 409: {
        const serving = (err.body as { servingNode?: unknown } | null)?.servingNode;
        const servingNode = typeof serving === 'number' ? serving : null;
        return {
          error: {
            kind: 'otherNode',
            servingNode,
            message: t('xsTrace.error.otherNode', { node: servingNode ?? '?' }),
          },
          retryable: false,
        };
      }
      default:
        return { error: { kind: 'server', message: errorMessage(err) }, retryable: err.status >= 500 };
    }
  }
  if (err instanceof NetworkError) {
    return { error: { kind: 'network', message: t('xsTrace.error.network') }, retryable: true };
  }
  return { error: { kind: 'server', message: errorMessage(err) }, retryable: false };
}

function sleep(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve) => {
    const timer = setTimeout(done, ms);
    function done() {
      clearTimeout(timer);
      signal.removeEventListener('abort', done);
      resolve();
    }
    signal.addEventListener('abort', done, { once: true });
  });
}

export function useLiveTrace() {
  const [state, dispatch] = useReducer(traceReducer, INITIAL_TRACE_STATE);
  const [recentLoading, setRecentLoading] = useState(false);
  const [recentError, setRecentError] = useState<string | null>(null);
  const [recentDropped, setRecentDropped] = useState(0);

  const runRef = useRef<AbortController | null>(null);
  const recentRef = useRef<AbortController | null>(null);
  const queueRef = useRef<TraceEvent[]>([]);
  const flushTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const flush = useCallback(() => {
    if (flushTimerRef.current !== null) clearTimeout(flushTimerRef.current);
    flushTimerRef.current = null;
    if (queueRef.current.length === 0) return;
    const events = queueRef.current;
    queueRef.current = [];
    dispatch({ type: 'events', events });
  }, []);

  const enqueue = useCallback(
    (event: TraceEvent) => {
      queueRef.current.push(event);
      flushTimerRef.current ??= setTimeout(flush, FLUSH_MS);
    },
    [flush],
  );

  const cancelRun = useCallback(() => {
    runRef.current?.abort();
    runRef.current = null;
  }, []);

  const run = useCallback(
    async (controller: AbortController, query: string) => {
      let attempt = 0;
      for (;;) {
        dispatch({ type: 'connect', attempt });
        let opened = false;
        try {
          const outcome = await streamTrace(query, controller.signal, {
            onOpen: () => {
              opened = true;
              dispatch({ type: 'open' });
            },
            onEvent: enqueue,
            onLagged: (dropped) => {
              flush();
              dispatch({ type: 'lagged', dropped });
            },
          });
          if (controller.signal.aborted) return;
          flush();
          if (outcome.kind === 'end') {
            if (runRef.current === controller) runRef.current = null;
            dispatch({ type: 'end', reason: outcome.reason });
            return;
          }
          // closed without an `end` message: treat it as a dropped connection
          throw new NetworkError(new Error('The server closed the stream'));
        } catch (err) {
          if (controller.signal.aborted || (isAbortError(err) && !(err instanceof StreamStalledError))) return;
          flush();
          const { error, retryable } = classify(err);
          const next = opened ? 1 : attempt + 1;
          if (retryable && next <= MAX_RECONNECTS) {
            dispatch({ type: 'connect', attempt: next });
            await sleep(backoffDelay(next, DEFAULT_RETRY_POLICY), controller.signal);
            if (controller.signal.aborted) return;
            attempt = next;
            continue;
          }
          if (runRef.current === controller) runRef.current = null;
          dispatch({ type: 'fail', error });
          return;
        }
      }
    },
    [enqueue, flush],
  );

  /** (Re)starts the live stream with these filters. */
  const start = useCallback(
    (filters: TraceFilters) => {
      cancelRun();
      const controller = new AbortController();
      runRef.current = controller;
      void run(controller, filterQuery(filters, { backfill: LIVE_BACKFILL }));
    },
    [cancelRun, run],
  );

  const stop = useCallback(() => {
    cancelRun();
    flush();
    dispatch({ type: 'stop' });
  }, [cancelRun, flush]);

  const loadRecent = useCallback(async (filters: TraceFilters) => {
    recentRef.current?.abort();
    const controller = new AbortController();
    recentRef.current = controller;
    setRecentLoading(true);
    setRecentError(null);
    try {
      const response = await fetchRecent(filterQuery(filters, { limit: RECENT_LIMIT }), controller.signal);
      const events = Array.isArray(response.events) ? response.events.filter(isTraceEvent) : [];
      dispatch({ type: 'recent', events, node: typeof response.node === 'number' ? response.node : null });
      setRecentDropped(typeof response.dropped === 'number' ? response.dropped : 0);
    } catch (err) {
      if (controller.signal.aborted) return;
      setRecentError(classify(err).error.message);
    } finally {
      if (recentRef.current === controller) {
        recentRef.current = null;
        setRecentLoading(false);
      }
    }
  }, []);

  const pause = useCallback(() => {
    flush();
    dispatch({ type: 'pause' });
  }, [flush]);

  const resume = useCallback(() => {
    flush();
    dispatch({ type: 'resume' });
  }, [flush]);

  const clear = useCallback(() => {
    queueRef.current = [];
    setRecentDropped(0);
    dispatch({ type: 'clear' });
  }, []);

  useEffect(
    () => () => {
      cancelRun();
      recentRef.current?.abort();
      if (flushTimerRef.current !== null) clearTimeout(flushTimerRef.current);
    },
    [cancelRun],
  );

  return {
    state,
    start,
    stop,
    pause,
    resume,
    clear,
    loadRecent,
    recent: {
      loading: recentLoading,
      error: recentError,
      dropped: recentDropped,
      dismissError: () => setRecentError(null),
    },
  };
}
