/*
 * SPDX-FileCopyrightText: 2026 XploreSuite contributors
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// Trace event shape of /api/xs/tracing/{recent,live} (docs/dashboard.md). Pure; unit tested.

export interface TraceSpan {
  type: string;
  keys: Record<string, unknown>;
}

export interface TraceEvent {
  id: number;
  /** Unix seconds (UTC). */
  ts: number;
  node: number;
  level: string;
  type: string;
  text: string;
  keys: Record<string, unknown>;
  span?: TraceSpan | null;
}

export interface RecentResponse {
  node: number;
  events: TraceEvent[];
  dropped: number;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

export function isTraceEvent(value: unknown): value is TraceEvent {
  if (!isRecord(value)) return false;
  const { id, ts, node, level, type, text, keys, span } = value;
  if (typeof id !== 'number' || typeof ts !== 'number' || typeof node !== 'number') return false;
  if (typeof level !== 'string' || typeof type !== 'string' || typeof text !== 'string') return false;
  if (!isRecord(keys)) return false;
  if (
    span !== undefined &&
    span !== null &&
    !(isRecord(span) && typeof span.type === 'string' && isRecord(span.keys))
  ) {
    return false;
  }
  return true;
}

/** Stable identity of an event across "load recent" and the live stream. */
export function eventKey(event: TraceEvent): string {
  return `${event.node}:${event.id}`;
}
