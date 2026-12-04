/*
 * SPDX-FileCopyrightText: 2026 XploreSuite contributors
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// Which metrics the dashboard shows, grouped into sections, cards and charts. Kind and unit
// mirror the metric catalogue of docs/dashboard.md; the server's /api/xs/ops/info catalogue
// wins when it says otherwise. Pure module (no imports from the app), unit tested.

import type { MetricInfo, MetricKind, MetricUnit } from './types';

/** Which direction of change is good news; colours the change indicator (never the only cue). */
export type Trend = 'upGood' | 'downGood' | 'neutral';

export interface MetricDef {
  id: string;
  kind: MetricKind;
  unit: MetricUnit;
  trend: Trend;
}

function counter(id: string, trend: Trend = 'neutral'): MetricDef {
  return { id, kind: 'counter', unit: 'count', trend };
}

function gauge(id: string, unit: MetricUnit, trend: Trend = 'neutral'): MetricDef {
  return { id, kind: 'gauge', unit, trend };
}

export const METRIC_DEFS: Readonly<Record<string, MetricDef>> = Object.fromEntries(
  [
    counter('mail.received'),
    counter('mail.submitted'),
    counter('mail.delivered.local'),
    counter('mail.delivered.remote'),
    counter('mail.deferred', 'downGood'),
    counter('mail.bounced', 'downGood'),
    counter('mail.rejected', 'downGood'),
    counter('spam.rejected', 'downGood'),
    counter('spam.junk', 'downGood'),
    counter('auth.success'),
    counter('auth.failed', 'downGood'),
    counter('security.banned', 'downGood'),
    counter('security.blocked', 'downGood'),
    gauge('queue.size', 'count', 'downGood'),
    gauge('conn.smtp', 'count'),
    gauge('conn.imap', 'count'),
    gauge('conn.pop3', 'count'),
    gauge('conn.http', 'count'),
    gauge('conn.sieve', 'count'),
    gauge('conn.smtp_out', 'count'),
    gauge('sys.cpu', 'percent', 'downGood'),
    gauge('sys.load1', 'ratio', 'downGood'),
    gauge('sys.mem.rss', 'bytes', 'downGood'),
    gauge('sys.mem.total', 'bytes'),
    gauge('sys.disk.total', 'bytes'),
    gauge('sys.disk.free', 'bytes', 'upGood'),
    gauge('storage.used', 'bytes'),
  ].map((def) => [def.id, def]),
);

export interface CardDef {
  metric: string;
  /** A second metric shown as context, e.g. "of 16 GB" for memory. */
  of?: string;
}

export type ChartId =
  | 'mailThroughput'
  | 'mailProblems'
  | 'queueSize'
  | 'signIns'
  | 'abuse'
  | 'connections'
  | 'cpu'
  | 'load'
  | 'memory'
  | 'disk';

export interface ChartDef {
  id: ChartId;
  metrics: readonly string[];
}

export interface SectionDef {
  id: 'mail' | 'queue' | 'security' | 'connections' | 'health';
  cards: readonly CardDef[];
  charts: readonly ChartDef[];
}

const cards = (...ids: string[]): CardDef[] => ids.map((metric) => ({ metric }));

export const SECTIONS: readonly SectionDef[] = [
  {
    id: 'mail',
    cards: cards(
      'mail.received',
      'mail.submitted',
      'mail.delivered.local',
      'mail.delivered.remote',
      'mail.deferred',
      'mail.bounced',
      'mail.rejected',
    ),
    charts: [
      {
        id: 'mailThroughput',
        metrics: ['mail.received', 'mail.submitted', 'mail.delivered.local', 'mail.delivered.remote'],
      },
      { id: 'mailProblems', metrics: ['mail.deferred', 'mail.bounced', 'mail.rejected'] },
    ],
  },
  {
    id: 'queue',
    cards: cards('queue.size'),
    charts: [{ id: 'queueSize', metrics: ['queue.size'] }],
  },
  {
    id: 'security',
    cards: cards('auth.success', 'auth.failed', 'spam.rejected', 'spam.junk', 'security.banned', 'security.blocked'),
    charts: [
      { id: 'signIns', metrics: ['auth.success', 'auth.failed'] },
      { id: 'abuse', metrics: ['spam.rejected', 'spam.junk', 'security.banned', 'security.blocked'] },
    ],
  },
  {
    id: 'connections',
    cards: cards('conn.smtp', 'conn.imap', 'conn.pop3', 'conn.http', 'conn.sieve', 'conn.smtp_out'),
    charts: [
      {
        id: 'connections',
        metrics: ['conn.smtp', 'conn.imap', 'conn.pop3', 'conn.http', 'conn.sieve', 'conn.smtp_out'],
      },
    ],
  },
  {
    id: 'health',
    cards: [
      { metric: 'sys.cpu' },
      { metric: 'sys.load1' },
      { metric: 'sys.mem.rss', of: 'sys.mem.total' },
      { metric: 'sys.disk.free', of: 'sys.disk.total' },
      { metric: 'storage.used' },
    ],
    charts: [
      { id: 'cpu', metrics: ['sys.cpu'] },
      { id: 'load', metrics: ['sys.load1'] },
      { id: 'memory', metrics: ['sys.mem.rss', 'sys.mem.total'] },
      { id: 'disk', metrics: ['sys.disk.free', 'sys.disk.total', 'storage.used'] },
    ],
  },
];

/** The definition of a metric, with kind and unit taken from the server's catalogue when given. */
export function resolveMetric(id: string, server?: readonly MetricInfo[]): MetricDef {
  const local = METRIC_DEFS[id];
  const remote = server?.find((m) => m.id === id);
  return {
    id,
    kind: remote?.kind ?? local?.kind ?? 'gauge',
    unit: remote?.unit ?? local?.unit ?? 'count',
    trend: local?.trend ?? 'neutral',
  };
}

/** i18n key segment for a metric id (dots are i18next key separators). */
export function metricKey(id: string): string {
  return id.replace(/\./g, '_');
}
