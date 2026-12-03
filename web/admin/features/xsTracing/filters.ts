/*
 * SPDX-FileCopyrightText: 2026 XploreSuite contributors
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// Trace filters as typed in the form, and their query parameters (applied by the server).
// Pure; unit tested.

export const LEVELS = ['debug', 'info', 'warn', 'error'] as const;
export type TraceLevel = (typeof LEVELS)[number];

export interface TraceFilters {
  /** Comma or space separated event types; an entry ending in `*` is a prefix (`smtp.*`). */
  types: string;
  /** Minimum level, or '' for the server default. */
  level: TraceLevel | '';
  account: string;
  ip: string;
  q: string;
}

export const EMPTY_FILTERS: TraceFilters = { types: '', level: '', account: '', ip: '', q: '' };

const TYPE_ENTRY = /^[A-Za-z0-9][A-Za-z0-9._-]*\*?$|^\*$/;

export function isTraceLevel(value: unknown): value is TraceLevel {
  return typeof value === 'string' && (LEVELS as readonly string[]).includes(value);
}

/** The type entries, trimmed, without empties and duplicates, in the order typed. */
export function typeEntries(types: string): string[] {
  const seen = new Set<string>();
  for (const entry of types.split(/[\s,]+/)) {
    const value = entry.trim();
    if (value) seen.add(value);
  }
  return [...seen];
}

/** Entries that are not an event type or a prefix ending in `*`. */
export function invalidTypeEntries(types: string): string[] {
  return typeEntries(types).filter((entry) => !TYPE_ENTRY.test(entry));
}

/** Query parameters for the filters (empty ones left out), in a stable order. */
export function filterParams(filters: TraceFilters): [string, string][] {
  const params: [string, string][] = [];
  const types = typeEntries(filters.types).filter((entry) => entry !== '*');
  if (types.length > 0) params.push(['type', types.join(',')]);
  if (filters.level) params.push(['level', filters.level]);
  const account = filters.account.trim();
  if (account) params.push(['account', account]);
  const ip = filters.ip.trim();
  if (ip) params.push(['ip', ip]);
  const q = filters.q.trim();
  if (q) params.push(['q', q]);
  return params;
}

/** Query string for a tracing route: the filters plus extra parameters such as `limit`. */
export function filterQuery(filters: TraceFilters, extra: Record<string, string | number> = {}): string {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(extra)) search.set(key, String(value));
  for (const [key, value] of filterParams(filters)) search.set(key, value);
  return search.toString();
}

/** True when both filter sets ask the server for the same events. */
export function sameFilters(a: TraceFilters, b: TraceFilters): boolean {
  return filterQuery(a) === filterQuery(b);
}

export function activeFilterCount(filters: TraceFilters): number {
  return filterParams(filters).length;
}
