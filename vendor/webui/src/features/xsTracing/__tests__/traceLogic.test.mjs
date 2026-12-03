/*
 * SPDX-FileCopyrightText: 2026 XploreSuite contributors
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// node --test vendor/webui/src/features/xs*/__tests__/*.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  EMPTY_FILTERS,
  activeFilterCount,
  filterQuery,
  invalidTypeEntries,
  sameFilters,
  typeEntries,
} from '../filters.ts';
import { INITIAL_TRACE_STATE, MAX_EVENTS, mergeEvents, traceReducer } from '../traceState.ts';
import { eventKey, isTraceEvent } from '../types.ts';
import { exportFileName } from '../exportFile.ts';

const ev = (id, ts = 1764753600 + id, node = 1) => ({
  id,
  ts,
  node,
  level: 'info',
  type: 'auth.failed',
  text: 'Authentication failed',
  keys: { remoteIp: '127.0.0.1' },
});

const reduce = (state, ...actions) => actions.reduce(traceReducer, state);

test('filters: type entries are split on commas and spaces, trimmed and deduplicated', () => {
  assert.deepEqual(typeEntries(' smtp.* , auth.failed  smtp.*,,'), ['smtp.*', 'auth.failed']);
  assert.deepEqual(invalidTypeEntries('smtp.*, sm*tp, auth.failed, *'), ['sm*tp']);
});

test('filters: query omits empty values and keeps a stable order', () => {
  const f = { types: 'smtp.*, auth.*', level: 'warn', account: ' Alice ', ip: '192.168.', q: '' };
  assert.equal(
    filterQuery(f, { backfill: 50 }),
    'backfill=50&type=smtp.*%2Cauth.*&level=warn&account=Alice&ip=192.168.',
  );
  assert.equal(filterQuery(EMPTY_FILTERS, { limit: 200 }), 'limit=200');
  assert.equal(activeFilterCount(f), 4);
  assert.ok(sameFilters({ ...EMPTY_FILTERS, q: '  ' }, EMPTY_FILTERS));
  assert.ok(!sameFilters({ ...EMPTY_FILTERS, q: 'x' }, EMPTY_FILTERS));
  assert.equal(filterQuery({ ...EMPTY_FILTERS, types: '*' }), '');
});

test('types: event validation and key', () => {
  assert.ok(isTraceEvent(ev(1)));
  assert.ok(isTraceEvent({ ...ev(1), span: { type: 'imap.connection-start', keys: {} } }));
  assert.ok(!isTraceEvent({ ...ev(1), id: '1' }));
  assert.ok(!isTraceEvent({ ...ev(1), span: { type: 1, keys: {} } }));
  assert.ok(!isTraceEvent(null));
  assert.equal(eventKey(ev(5, 0, 2)), '2:5');
});

test('merge: deduplicates, sorts out-of-order input and keeps the newest max', () => {
  const { events, removed } = mergeEvents([ev(3), ev(4)], [ev(1), ev(4), ev(5)], 3);
  assert.deepEqual(
    events.map((e) => e.id),
    [3, 4, 5],
  );
  assert.equal(removed, 1);
  const same = [ev(1)];
  assert.equal(mergeEvents(same, [ev(1)]).events, same);
});

test('reducer: bounded list keeps the newest 1000 and counts evictions', () => {
  const batch = Array.from({ length: MAX_EVENTS + 25 }, (_, i) => ev(i + 1));
  const s = reduce(
    INITIAL_TRACE_STATE,
    { type: 'connect', attempt: 0 },
    { type: 'open' },
    { type: 'events', events: batch },
  );
  assert.equal(s.connection, 'live');
  assert.equal(s.events.length, MAX_EVENTS);
  assert.equal(s.events[0].id, 26);
  assert.equal(s.evicted, 25);
  assert.equal(s.node, 1);
});

test('reducer: pause buffers and counts, resume shows them', () => {
  let s = reduce(
    INITIAL_TRACE_STATE,
    { type: 'connect', attempt: 0 },
    { type: 'open' },
    { type: 'events', events: [ev(1)] },
    { type: 'pause' },
    { type: 'events', events: [ev(2), ev(3)] },
    { type: 'events', events: [ev(3), ev(1)] }, // duplicates (backfill overlap) are not counted
  );
  assert.equal(s.paused, true);
  assert.equal(s.events.length, 1);
  assert.equal(s.pendingCount, 2);
  s = traceReducer(s, { type: 'resume' });
  assert.equal(s.paused, false);
  assert.deepEqual(
    s.events.map((e) => e.id),
    [1, 2, 3],
  );
  assert.equal(s.pendingCount, 0);
});

test('reducer: overflow while paused is counted as evicted on resume', () => {
  const many = Array.from({ length: MAX_EVENTS + 10 }, (_, i) => ev(i + 1));
  let s = reduce(INITIAL_TRACE_STATE, { type: 'connect', attempt: 0 }, { type: 'open' }, { type: 'pause' });
  s = traceReducer(s, { type: 'events', events: many });
  assert.equal(s.pendingCount, MAX_EVENTS + 10);
  assert.equal(s.pending.length, MAX_EVENTS);
  s = traceReducer(s, { type: 'resume' });
  assert.equal(s.events.length, MAX_EVENTS);
  assert.equal(s.evicted, 10);
});

test('reducer: lagged, end, stop, fail and clear', () => {
  let s = reduce(INITIAL_TRACE_STATE, { type: 'connect', attempt: 0 }, { type: 'open' });
  s = reduce(s, { type: 'lagged', dropped: 4 }, { type: 'lagged', dropped: 0 }, { type: 'lagged', dropped: 2 });
  assert.equal(s.serverDropped, 6);
  s = reduce(s, { type: 'pause' }, { type: 'events', events: [ev(9)] }, { type: 'end', reason: 'max-duration' });
  assert.equal(s.connection, 'ended');
  assert.equal(s.endReason, 'max-duration');
  assert.equal(s.paused, false);
  assert.equal(s.events.length, 1, 'pending events are kept when the stream ends');
  s = reduce(s, { type: 'connect', attempt: 0 });
  assert.equal(s.endReason, null);
  s = traceReducer(s, { type: 'stop' });
  assert.equal(s.endReason, 'stopped');
  s = reduce(s, { type: 'connect', attempt: 0 }, { type: 'fail', error: { kind: 'tooMany', message: 'x' } });
  assert.equal(s.connection, 'error');
  assert.equal(s.error.kind, 'tooMany');
  assert.equal(traceReducer(s, { type: 'pause' }).paused, false, 'cannot pause without a connection');
  s = traceReducer(s, { type: 'clear' });
  assert.equal(s.events.length, 0);
  assert.equal(s.serverDropped, 0);
});

test('reducer: reconnect attempt is shown, then reset when open', () => {
  let s = traceReducer(INITIAL_TRACE_STATE, { type: 'connect', attempt: 2 });
  assert.equal(s.attempt, 2);
  s = traceReducer(s, { type: 'open' });
  assert.equal(s.attempt, 0);
});

test('reducer: recent events merge with live ones without duplicates', () => {
  let s = reduce(
    INITIAL_TRACE_STATE,
    { type: 'connect', attempt: 0 },
    { type: 'open' },
    { type: 'events', events: [ev(10)] },
  );
  s = traceReducer(s, { type: 'recent', events: [ev(8), ev(9), ev(10)], node: 1 });
  assert.deepEqual(
    s.events.map((e) => e.id),
    [8, 9, 10],
  );
});

test('export file name uses local time', () => {
  assert.equal(exportFileName(new Date(2026, 11, 3, 9, 5, 7)), 'xploresuite-trace-20261203-090507.json');
});
