/*
 * SPDX-FileCopyrightText: 2026 XploreSuite contributors
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { useId } from 'react';
import { useTranslation } from '@admin/i18n';
import {
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
  type TooltipContentProps,
} from 'recharts';
import { formatTime } from '@admin/lib/format';
import { XS_NS } from '../xsI18n';
import { seriesStats, type ChartRow } from '../metrics';
import { formatBucket, formatMetricValue, formatTick } from '../format';
import type { MetricKind, MetricUnit, RangeId } from '../types';

// Theme tokens only (light and dark come from the theme). Series also differ by dash pattern,
// so they can be told apart without colour.
const SERIES_COLORS = [
  'var(--chart-1)',
  'var(--chart-2)',
  'var(--chart-3)',
  'var(--chart-4)',
  'var(--chart-5)',
  'var(--muted-foreground)',
];
const SERIES_DASHES = [undefined, '7 4', '2 3', '10 4 2 4', '4 2', '1 4'];

export interface ChartSeries {
  id: string;
  label: string;
}

interface MetricChartProps {
  title: string;
  series: readonly ChartSeries[];
  rows: readonly ChartRow[];
  unit: MetricUnit;
  kind: MetricKind;
  range: RangeId;
  step: number;
  reducedMotion: boolean;
}

function LegendSwatch({ index }: { index: number }) {
  return (
    <svg aria-hidden="true" width="22" height="8" className="shrink-0">
      <line
        x1="1"
        y1="4"
        x2="21"
        y2="4"
        stroke={SERIES_COLORS[index % SERIES_COLORS.length]}
        strokeWidth="2.5"
        strokeDasharray={SERIES_DASHES[index % SERIES_DASHES.length]}
        strokeLinecap="round"
      />
    </svg>
  );
}

function ChartTooltip({
  active,
  payload,
  label,
  unit,
  range,
}: Pick<TooltipContentProps<number, string>, 'active' | 'payload' | 'label'> & { unit: MetricUnit; range: RangeId }) {
  if (!active || !payload?.length || typeof label !== 'number') return null;
  return (
    <div className="popover-surface p-2.5 text-sm">
      <p className="mb-1 text-xs text-muted-foreground">{formatBucket(label, range)}</p>
      {payload.map((entry, i) => (
        <div key={String(entry.dataKey ?? i)} className="flex items-center gap-2">
          <span className="text-muted-foreground">{String(entry.name ?? '')}</span>
          <span className="ml-auto pl-3 font-medium tabular-nums">
            {formatMetricValue(typeof entry.value === 'number' ? entry.value : null, unit)}
          </span>
        </div>
      ))}
    </div>
  );
}

export function MetricChart({ title, series, rows, unit, kind, range, step, reducedMotion }: MetricChartProps) {
  const { t } = useTranslation(XS_NS);
  const titleId = useId();
  const summaryId = useId();
  const per = kind === 'counter' ? t(`xsDash.chart.per_${step}`, { defaultValue: t('xsDash.chart.perBucket') }) : '';

  const summary = series
    .map((s) => {
      const stats = seriesStats(rows, s.id);
      if (!stats) return t('xsDash.chart.summaryNone', { label: s.label });
      const fmt = (v: number) => formatMetricValue(v, unit);
      return kind === 'counter'
        ? t('xsDash.chart.summaryCounter', {
            label: s.label,
            total: fmt(stats.sum),
            max: fmt(stats.max),
            per,
            at: formatTime(stats.maxAt),
          })
        : t('xsDash.chart.summaryGauge', {
            label: s.label,
            last: fmt(stats.last),
            min: fmt(stats.min),
            max: fmt(stats.max),
          });
    })
    .join(' ');

  return (
    <figure
      role="group"
      aria-labelledby={titleId}
      aria-describedby={summaryId}
      className="tile flex min-w-0 flex-col p-4"
    >
      <figcaption className="mb-2 flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
        <h3 id={titleId} className="section-title">
          {title}
        </h3>
        {per && <span className="text-xs text-muted-foreground">{per}</span>}
      </figcaption>
      <p id={summaryId} className="sr-only">
        {summary}
      </p>
      <div aria-hidden="true" className="h-52 w-full">
        <ResponsiveContainer width="100%" height="100%">
          <LineChart
            data={rows as ChartRow[]}
            margin={{ top: 6, right: 8, bottom: 0, left: 0 }}
            accessibilityLayer={false}
          >
            <CartesianGrid stroke="var(--border)" vertical={false} />
            <XAxis
              dataKey="ts"
              type="number"
              scale="time"
              domain={['dataMin', 'dataMax']}
              tickFormatter={(v: number) => formatTick(v, range)}
              tick={{ fill: 'var(--muted-foreground)', fontSize: 11 }}
              stroke="var(--input)"
              tickLine={false}
              minTickGap={24}
            />
            <YAxis
              tickFormatter={(v: number) => formatMetricValue(v, unit)}
              tick={{ fill: 'var(--muted-foreground)', fontSize: 11 }}
              stroke="var(--input)"
              tickLine={false}
              axisLine={false}
              width={56}
              allowDecimals={unit !== 'count'}
            />
            <Tooltip
              cursor={{ stroke: 'var(--input)' }}
              isAnimationActive={!reducedMotion}
              content={(props) => <ChartTooltip {...props} unit={unit} range={range} />}
            />
            {series.map((s, i) => (
              <Line
                key={s.id}
                type="monotone"
                dataKey={s.id}
                name={s.label}
                stroke={SERIES_COLORS[i % SERIES_COLORS.length]}
                strokeDasharray={SERIES_DASHES[i % SERIES_DASHES.length]}
                strokeWidth={2}
                dot={false}
                activeDot={{ r: 3 }}
                connectNulls={false}
                // no line animation: it would replay on every 30 s refresh
                isAnimationActive={false}
              />
            ))}
          </LineChart>
        </ResponsiveContainer>
      </div>
      {series.length > 1 && (
        <ul
          className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground"
          aria-label={t('xsDash.chart.legend')}
        >
          {series.map((s, i) => (
            <li key={s.id} className="flex items-center gap-1.5">
              <LegendSwatch index={i} />
              {s.label}
            </li>
          ))}
        </ul>
      )}
      <details className="mt-2 text-xs">
        <summary className="w-fit cursor-pointer rounded text-muted-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring">
          {t('xsDash.chart.showTable')}
        </summary>
        <div className="mt-2 max-h-64 overflow-auto rounded-lg border">
          <table className="w-full text-left tabular-nums">
            <caption className="sr-only">{title}</caption>
            <thead className="sticky top-0 bg-card">
              <tr>
                <th scope="col" className="px-2 py-1 font-semibold">
                  {t('xsDash.chart.time')}
                </th>
                {series.map((s) => (
                  <th key={s.id} scope="col" className="px-2 py-1 font-semibold">
                    {s.label}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {[...rows].reverse().map((row) => (
                <tr key={row.ts} className="border-t">
                  <th scope="row" className="px-2 py-1 font-normal text-muted-foreground">
                    {formatBucket(row.ts, range)}
                  </th>
                  {series.map((s) => (
                    <td key={s.id} className="px-2 py-1">
                      {formatMetricValue(row[s.id], unit)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </figure>
  );
}
