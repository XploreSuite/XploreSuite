/*
 * SPDX-FileCopyrightText: 2026 XploreSuite contributors
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// Pure helpers for the dashboard: change vs previous period, series -> chart rows, series
// statistics for the text summaries, range and node selection. No app imports; unit tested.

import type { OpsNode, RangeId, SeriesResponse } from './types';

export const RANGES: readonly RangeId[] = ['1h', '24h', '7d'];
export const DEFAULT_RANGE: RangeId = '1h';

export function isRangeId(value: unknown): value is RangeId {
  return typeof value === 'string' && (RANGES as readonly string[]).includes(value);
}

/** Ranges offered by the server, in our order; all of ours when the server lists none we know. */
export function availableRanges(serverRanges: readonly string[] | undefined): RangeId[] {
  const known = RANGES.filter((r) => serverRanges?.includes(r));
  return known.length > 0 ? known : [...RANGES];
}

export type Change =
  { kind: 'none' } | { kind: 'same' } | { kind: 'up' | 'down'; delta: number; percent: number | null };

/**
 * Change of `current` against `previous`. `percent` is null when the previous value was 0 (any
 * growth from nothing is not a meaningful percentage). Missing or non-finite values give 'none'.
 */
export function computeChange(current: number | null | undefined, previous: number | null | undefined): Change {
  if (current == null || previous == null || !Number.isFinite(current) || !Number.isFinite(previous)) {
    return { kind: 'none' };
  }
  const delta = current - previous;
  // tolerate float noise on averaged gauges
  const scale = Math.max(Math.abs(current), Math.abs(previous), 1);
  if (Math.abs(delta) <= scale * 1e-9) return { kind: 'same' };
  const percent = previous === 0 ? null : (delta / Math.abs(previous)) * 100;
  return { kind: delta > 0 ? 'up' : 'down', delta, percent };
}

export interface ChartRow {
  /** Bucket start in milliseconds since the epoch (UTC), ready for Date. */
  ts: number;
  [metric: string]: number | null;
}

/** One row per bucket with the requested metrics as columns; missing values become null. */
export function seriesToRows(response: SeriesResponse, metrics: readonly string[]): ChartRow[] {
  return response.timestamps.map((ts, i) => {
    const row: ChartRow = { ts: ts * 1000 };
    for (const id of metrics) {
      const value = response.series[id]?.[i];
      row[id] = typeof value === 'number' && Number.isFinite(value) ? value : null;
    }
    return row;
  });
}

export interface SeriesStats {
  points: number;
  min: number;
  max: number;
  maxAt: number;
  sum: number;
  avg: number;
  last: number;
  lastAt: number;
}

/** Statistics over the non-null values of one column of chart rows; null when there are none. */
export function seriesStats(rows: readonly ChartRow[], metric: string): SeriesStats | null {
  let stats: SeriesStats | null = null;
  for (const row of rows) {
    const value = row[metric];
    if (value === null || value === undefined) continue;
    if (!stats) {
      stats = { points: 1, min: value, max: value, maxAt: row.ts, sum: value, avg: value, last: value, lastAt: row.ts };
      continue;
    }
    stats.points++;
    stats.sum += value;
    if (value < stats.min) stats.min = value;
    if (value > stats.max) {
      stats.max = value;
      stats.maxAt = row.ts;
    }
    stats.last = value;
    stats.lastAt = row.ts;
  }
  if (stats) stats.avg = stats.sum / stats.points;
  return stats;
}

/** True when the response holds at least one sample of any metric. */
export function hasAnyData(response: SeriesResponse | undefined): boolean {
  if (!response) return false;
  for (const values of Object.values(response.series)) {
    if (values.some((v) => typeof v === 'number')) return true;
  }
  for (const summary of Object.values(response.summary)) {
    if (typeof summary.current === 'number') return true;
  }
  return false;
}

export type NodeChoice = { value: 'self' } | { value: 'all' } | { value: string; node: OpsNode };

/** Node picker options: "this node", "all nodes", then every node by id. Empty for one node. */
export function nodeChoices(nodes: readonly OpsNode[]): NodeChoice[] {
  const unique = [...new Map(nodes.map((n) => [n.id, n])).values()].sort((a, b) => a.id - b.id);
  if (unique.length < 2) return [];
  return [{ value: 'self' }, { value: 'all' }, ...unique.map((node) => ({ value: String(node.id), node }))];
}

/** The node selection from a URL parameter, falling back to 'self' for anything unknown. */
export function parseNodeSelection(raw: string | null, nodes: readonly OpsNode[]): string {
  if (raw === 'all' || raw === 'self') return raw;
  if (raw && /^\d+$/.test(raw) && nodes.some((n) => String(n.id) === raw)) return raw;
  return 'self';
}
