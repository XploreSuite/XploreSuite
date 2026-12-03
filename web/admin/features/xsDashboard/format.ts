/*
 * SPDX-FileCopyrightText: 2026 XploreSuite contributors
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { formatCompactNumber, formatDate, formatNumber, formatPercent, formatSize, formatTime } from '@admin/lib/format';
import type { Change } from './metrics';
import type { MetricUnit, RangeId } from './types';

const NO_VALUE = '–';

export function formatMetricValue(value: number | null | undefined, unit: MetricUnit): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return NO_VALUE;
  switch (unit) {
    case 'bytes':
      return formatSize(value, { compact: true });
    case 'percent':
      return formatPercent(value, value >= 100 ? 0 : 1);
    case 'ratio':
      return formatNumber(value, { maximumFractionDigits: 2 });
    case 'count':
      return Number.isInteger(value) ? formatCompactNumber(value) : formatNumber(value, { maximumFractionDigits: 1 });
  }
}

/** "+4 (+50 %)", "−1.2 GB (−3 %)", or "+4" when there is no meaningful percentage. */
export function formatChange(change: Change, unit: MetricUnit): string {
  if (change.kind !== 'up' && change.kind !== 'down') return '';
  const sign = change.delta > 0 ? '+' : '−';
  const amount = `${sign}${formatMetricValue(Math.abs(change.delta), unit)}`;
  if (change.percent === null) return amount;
  const pct = formatNumber(Math.abs(change.percent) / 100, { style: 'percent', maximumFractionDigits: 0 });
  return `${amount} (${sign}${pct})`;
}

/** Axis tick for a bucket start (milliseconds) in the browser's local time zone. */
export function formatTick(ms: number, range: RangeId): string {
  if (range === '7d') return formatDate(ms, { weekday: 'short', day: 'numeric' });
  return formatTime(ms);
}

export function formatBucket(ms: number, range: RangeId): string {
  if (range === '7d') return formatDate(ms, { weekday: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
  return formatDate(ms, { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
}
