/*
 * SPDX-FileCopyrightText: 2026 XploreSuite contributors
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// Response shapes of the XploreSuite ops API (docs/dashboard.md).

export type MetricKind = 'counter' | 'gauge';
export type MetricUnit = 'count' | 'bytes' | 'percent' | 'ratio';
export type MetricAggregate = 'sum' | 'max' | 'avg';
export type RangeId = '1h' | '24h' | '7d';

export interface MetricInfo {
  id: string;
  kind: MetricKind;
  unit: MetricUnit;
  group: string;
  label: string;
  aggregate: MetricAggregate;
}

export interface OpsNode {
  id: number;
  hostname: string;
  lastSeen: number;
  self: boolean;
}

export interface OpsInfo {
  node: { id: number; hostname: string; version: string; startedAt: number; uptime: number };
  nodes: OpsNode[];
  sampleInterval: number;
  persistInterval: number;
  retentionDays: number;
  ranges: string[];
  webPush: { enabled: boolean; vapidPublicKey: string | null };
  tracing: { maxSessions: number; maxSessionSeconds: number; bufferSize: number };
  metrics: MetricInfo[];
}

export interface MetricSummary {
  current: number | null;
  previous: number | null;
}

export interface SeriesResponse {
  range: string;
  step: number;
  from: number;
  to: number;
  node: string;
  nodes: number[];
  timestamps: number[];
  series: Record<string, (number | null)[]>;
  summary: Record<string, MetricSummary>;
}
