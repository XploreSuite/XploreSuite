/*
 * SPDX-FileCopyrightText: 2026 XploreSuite contributors
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// node --test vendor/webui/src/features/xs*/__tests__/*.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  availableRanges,
  computeChange,
  hasAnyData,
  isRangeId,
  nodeChoices,
  parseNodeSelection,
  seriesStats,
  seriesToRows,
} from '../metrics.ts';
import { metricKey, resolveMetric, SECTIONS, METRIC_DEFS } from '../catalogue.ts';

const response = {
  range: '1h',
  step: 60,
  from: 1764750000,
  to: 1764753600,
  node: 'self',
  nodes: [1],
  timestamps: [1764750000, 1764750060, 1764750120],
  series: { 'mail.received': [0, 2, 5], 'queue.size': [1, null, 3] },
  summary: { 'mail.received': { current: 7, previous: 8 }, 'queue.size': { current: 3, previous: null } },
};

test('change: up, down, same, none and growth from zero', () => {
  assert.deepEqual(computeChange(12, 8), { kind: 'up', delta: 4, percent: 50 });
  assert.deepEqual(computeChange(6, 8), { kind: 'down', delta: -2, percent: -25 });
  assert.deepEqual(computeChange(3, 3), { kind: 'same' });
  assert.deepEqual(computeChange(0.1 + 0.2, 0.3), { kind: 'same' });
  assert.deepEqual(computeChange(5, 0), { kind: 'up', delta: 5, percent: null });
  assert.deepEqual(computeChange(5, null), { kind: 'none' });
  assert.deepEqual(computeChange(null, 5), { kind: 'none' });
  assert.deepEqual(computeChange(undefined, undefined), { kind: 'none' });
  assert.deepEqual(computeChange(Number.NaN, 1), { kind: 'none' });
  assert.deepEqual(computeChange(-2, -4), { kind: 'up', delta: 2, percent: 50 });
});

test('rows: one per bucket, ms timestamps, nulls for gaps and unknown metrics', () => {
  const rows = seriesToRows(response, ['mail.received', 'queue.size', 'nope']);
  assert.equal(rows.length, 3);
  assert.deepEqual(rows[1], { ts: 1764750060000, 'mail.received': 2, 'queue.size': null, nope: null });
});

test('stats: ignore nulls, track max time and last value', () => {
  const rows = seriesToRows(response, ['queue.size', 'mail.received']);
  const q = seriesStats(rows, 'queue.size');
  assert.equal(q.points, 2);
  assert.equal(q.min, 1);
  assert.equal(q.max, 3);
  assert.equal(q.maxAt, 1764750120000);
  assert.equal(q.avg, 2);
  assert.equal(q.last, 3);
  assert.equal(seriesStats(rows, 'mail.received').sum, 7);
  assert.equal(seriesStats(seriesToRows(response, ['x']), 'x'), null);
});

test('empty data detection', () => {
  assert.ok(hasAnyData(response));
  assert.ok(!hasAnyData(undefined));
  assert.ok(
    !hasAnyData({
      ...response,
      series: { a: [null, null] },
      summary: { a: { current: null, previous: null } },
    }),
  );
});

test('ranges and node selection', () => {
  assert.ok(isRangeId('24h'));
  assert.ok(!isRangeId('2h'));
  assert.deepEqual(availableRanges(['7d', '1h']), ['1h', '7d']);
  assert.deepEqual(availableRanges(undefined), ['1h', '24h', '7d']);
  const nodes = [
    { id: 2, hostname: 'b', lastSeen: 0, self: false },
    { id: 1, hostname: 'a', lastSeen: 0, self: true },
  ];
  assert.deepEqual(nodeChoices([nodes[1]]), []);
  assert.deepEqual(
    nodeChoices(nodes).map((c) => c.value),
    ['self', 'all', '1', '2'],
  );
  assert.equal(parseNodeSelection('2', nodes), '2');
  assert.equal(parseNodeSelection('9', nodes), 'self');
  assert.equal(parseNodeSelection('all', []), 'all');
  assert.equal(parseNodeSelection(null, nodes), 'self');
});

test('catalogue: every shown metric is defined; server kind/unit wins', () => {
  for (const section of SECTIONS) {
    for (const card of section.cards) assert.ok(METRIC_DEFS[card.metric], card.metric);
    for (const chart of section.charts) {
      for (const id of chart.metrics) assert.ok(METRIC_DEFS[id], id);
      const units = new Set(chart.metrics.map((id) => METRIC_DEFS[id].unit));
      assert.equal(units.size, 1, `one unit per chart (${chart.id})`);
    }
  }
  assert.equal(METRIC_DEFS['sys.cpu'].unit, 'percent');
  const def = resolveMetric('mail.received', [
    { id: 'mail.received', kind: 'gauge', unit: 'ratio', group: 'mail', label: 'x', aggregate: 'sum' },
  ]);
  assert.equal(def.kind, 'gauge');
  assert.equal(def.unit, 'ratio');
  assert.equal(resolveMetric('unknown.metric').kind, 'gauge');
  assert.equal(metricKey('mail.delivered.local'), 'mail_delivered_local');
});
