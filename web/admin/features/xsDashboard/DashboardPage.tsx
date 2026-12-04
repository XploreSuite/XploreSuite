/*
 * SPDX-FileCopyrightText: 2026 XploreSuite contributors
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { useId, useRef, useState, type ReactNode } from 'react';
import { useSearchParams } from '@admin/lib/router';
import { useTranslation } from '@admin/i18n';
import { Pause, Play, RefreshCw } from '@/components/icons';
import { Button } from '@/components/ui/button';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { LoadingFallback } from '@admin/components/common/LoadingFallback';
import { errorMessage } from '@admin/lib/jmapErrors';
import { formatElapsed, formatTime } from '@admin/lib/format';
import { cn } from '@admin/lib/utils';
import { XS_NS } from './xsI18n';
import { useMetricSeries, useOpsInfo } from './api';
import { metricKey, resolveMetric, SECTIONS, type SectionDef } from './catalogue';
import {
  availableRanges,
  DEFAULT_RANGE,
  hasAnyData,
  isRangeId,
  nodeChoices,
  parseNodeSelection,
  seriesToRows,
} from './metrics';
import { formatMetricValue } from './format';
import { useCardGrid } from './cardGrid';
import { useReducedMotion } from './useReducedMotion';
import { chartTitle, metricLabelFor, rangeLabel, sectionTitle } from './xsLabels';
import { MetricCard } from './components/MetricCard';
import { MetricChart } from './components/MetricChart';
import { WebPushCard } from './components/WebPushCard';
import { ErrorPanel } from './components/ErrorPanel';
import type { MetricInfo, OpsInfo, RangeId, SeriesResponse } from './types';

type TFn = ReturnType<typeof useTranslation>['t'];

function metricLabel(t: TFn, id: string, server: readonly MetricInfo[] | undefined): string {
  const fallback = server?.find((m) => m.id === id)?.label ?? id;
  return metricLabelFor(t, metricKey(id), fallback);
}

function RangeSwitcher({
  ranges,
  value,
  onChange,
}: {
  ranges: readonly RangeId[];
  value: RangeId;
  onChange: (range: RangeId) => void;
}) {
  const { t } = useTranslation(XS_NS);
  return (
    <div
      role="group"
      aria-label={t('xsDash.toolbar.range')}
      className="flex items-center gap-0.5 rounded-full bg-muted p-1"
    >
      {ranges.map((range) => {
        const active = range === value;
        return (
          <Button
            key={range}
            type="button"
            variant="ghost"
            size="sm"
            aria-pressed={active}
            onClick={() => onChange(range)}
            className={cn(
              'h-7 rounded-full px-3',
              active && 'bg-card text-foreground shadow-tile hover:bg-card hover:text-foreground',
            )}
          >
            <span aria-hidden="true">{rangeLabel(t, range, 'short')}</span>
            <span className="sr-only">{rangeLabel(t, range, 'long')}</span>
          </Button>
        );
      })}
    </div>
  );
}

function NodePicker({ info, value, onChange }: { info: OpsInfo; value: string; onChange: (node: string) => void }) {
  const { t } = useTranslation(XS_NS);
  const id = useId();
  const choices = nodeChoices(info.nodes);
  if (choices.length === 0) return null;
  return (
    <div className="flex items-center gap-2">
      <label htmlFor={id} className="text-sm text-muted-foreground">
        {t('xsDash.toolbar.node')}
      </label>
      <Select value={value} onValueChange={onChange}>
        <SelectTrigger id={id} className="h-8 w-auto min-w-40">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {choices.map((choice) => (
            <SelectItem key={choice.value} value={choice.value}>
              {'node' in choice
                ? t('xsDash.toolbar.nodeId', { id: choice.node.id, hostname: choice.node.hostname })
                : choice.value === 'all'
                  ? t('xsDash.toolbar.allNodes')
                  : t('xsDash.toolbar.thisNode', { id: info.node.id })}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}

function Section({
  section,
  data,
  info,
  range,
  reducedMotion,
}: {
  section: SectionDef;
  data: SeriesResponse;
  info: OpsInfo;
  range: RangeId;
  reducedMotion: boolean;
}) {
  const { t } = useTranslation(XS_NS);
  const headingId = useId();
  const server = info.metrics;
  const cardsRef = useRef<HTMLDivElement>(null);
  const cardGrid = useCardGrid(cardsRef, section.cards.length);
  return (
    <section aria-labelledby={headingId} className="space-y-3">
      <h2 id={headingId} className="section-title px-1">
        {sectionTitle(t, section.id)}
      </h2>
      <div ref={cardsRef} className="grid grid-cols-[repeat(auto-fill,minmax(10rem,1fr))] gap-3" style={cardGrid.style}>
        {section.cards.map((card, index) => {
          const def = resolveMetric(card.metric, server);
          const ofDef = card.of ? resolveMetric(card.of, server) : null;
          const ofValue = ofDef ? (data.summary[ofDef.id]?.current ?? null) : null;
          return (
            <MetricCard
              key={card.metric}
              def={def}
              label={metricLabel(t, card.metric, server)}
              summary={data.summary[card.metric]}
              range={range}
              of={ofDef && ofValue !== null ? formatMetricValue(ofValue, ofDef.unit) : undefined}
              className={cardGrid.lastSpans && index === section.cards.length - 1 ? 'col-span-full' : undefined}
            />
          );
        })}
      </div>
      <div className="grid gap-3 lg:grid-cols-2">
        {section.charts.map((chart) => {
          const first = resolveMetric(chart.metrics[0], server);
          return (
            <MetricChart
              key={chart.id}
              title={chartTitle(t, chart.id)}
              series={chart.metrics.map((id) => ({ id, label: metricLabel(t, id, server) }))}
              rows={seriesToRows(data, chart.metrics)}
              unit={first.unit}
              kind={first.kind}
              range={range}
              step={data.step}
              reducedMotion={reducedMotion}
            />
          );
        })}
      </div>
    </section>
  );
}

export function DashboardPage() {
  const { t } = useTranslation(XS_NS);
  const reducedMotion = useReducedMotion();
  const [params, setParams] = useSearchParams();
  const [autoRefresh, setAutoRefresh] = useState(true);

  const info = useOpsInfo(autoRefresh);
  const ranges = availableRanges(info.data?.ranges);
  const rawRange = params.get('range');
  const range: RangeId = isRangeId(rawRange) && ranges.includes(rawRange) ? rawRange : DEFAULT_RANGE;
  const node = parseNodeSelection(params.get('node'), info.data?.nodes ?? []);
  const series = useMetricSeries(range, node, info.isSuccess, autoRefresh);

  const setParam = (key: string, value: string, fallback: string) =>
    setParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        if (value === fallback) next.delete(key);
        else next.set(key, value);
        return next;
      },
      { replace: true },
    );

  const refreshing = info.isFetching || series.isFetching;
  const refreshNow = () => {
    void info.refetch();
    if (info.isSuccess) void series.refetch();
  };

  const header = (
    <div className="flex flex-wrap items-end justify-between gap-4 px-1 pb-1 pt-3">
      <div className="min-w-0 space-y-1">
        <h1 className="page-title">{t('xsDash.title')}</h1>
        {info.data && (
          <p className="text-sm text-muted-foreground">
            {t('xsDash.subtitle', {
              hostname: info.data.node.hostname,
              id: info.data.node.id,
              version: info.data.node.version,
              uptime: formatElapsed(info.data.node.uptime * 1000),
            })}
          </p>
        )}
      </div>
      {info.data && (
        <div className="flex flex-wrap items-center gap-3">
          <NodePicker info={info.data} value={node} onChange={(v) => setParam('node', v, 'self')} />
          <RangeSwitcher ranges={ranges} value={range} onChange={(v) => setParam('range', v, DEFAULT_RANGE)} />
          <div className="flex items-center gap-1.5">
            <Button
              type="button"
              variant="outline"
              size="sm"
              aria-pressed={!autoRefresh}
              onClick={() => setAutoRefresh((v) => !v)}
            >
              {autoRefresh ? <Pause aria-hidden="true" /> : <Play aria-hidden="true" />}
              {autoRefresh ? t('xsDash.toolbar.pauseRefresh') : t('xsDash.toolbar.resumeRefresh')}
            </Button>
            <Button
              type="button"
              variant="outline"
              size="icon-sm"
              onClick={refreshNow}
              disabled={refreshing}
              aria-label={t('xsDash.toolbar.refreshNow')}
              title={t('xsDash.toolbar.refreshNow')}
            >
              <RefreshCw aria-hidden="true" className={cn(refreshing && 'motion-safe:animate-spin')} />
            </Button>
          </div>
        </div>
      )}
    </div>
  );

  let body: ReactNode;
  if (info.isPending) {
    body = <LoadingFallback />;
  } else if (info.isError) {
    body = (
      <ErrorPanel
        title={t('xsDash.error.info')}
        message={errorMessage(info.error)}
        onRetry={() => void info.refetch()}
        retrying={info.isFetching}
      />
    );
  } else if (series.isPending) {
    body = <LoadingFallback />;
  } else if (series.isError && !series.data) {
    body = (
      <ErrorPanel
        title={t('xsDash.error.series')}
        message={errorMessage(series.error)}
        onRetry={() => void series.refetch()}
        retrying={series.isFetching}
      />
    );
  } else if (series.data) {
    const data = series.data;
    body = (
      <>
        {series.isError && (
          <ErrorPanel
            compact
            title={t('xsDash.error.refresh')}
            message={errorMessage(series.error)}
            onRetry={() => void series.refetch()}
            retrying={series.isFetching}
          />
        )}
        {!hasAnyData(data) ? (
          <div role="status" className="tile p-8 text-center text-sm text-muted-foreground">
            {t('xsDash.empty', { seconds: info.data.sampleInterval })}
          </div>
        ) : (
          SECTIONS.map((section) => (
            <Section
              key={section.id}
              section={section}
              data={data}
              info={info.data}
              range={range}
              reducedMotion={reducedMotion}
            />
          ))
        )}
      </>
    );
  }

  return (
    <div className="space-y-6 pb-6">
      {header}
      {body}
      {info.data && (
        <div className="grid gap-3 lg:grid-cols-2">
          <WebPushCard webPush={info.data.webPush} />
          {series.dataUpdatedAt > 0 && (
            <p className="self-end px-1 text-xs text-muted-foreground lg:text-right">
              {t('xsDash.updatedAt', { time: formatTime(series.dataUpdatedAt, { seconds: true }) })}
              {' · '}
              {autoRefresh ? t('xsDash.autoRefreshOn') : t('xsDash.autoRefreshOff')}
            </p>
          )}
        </div>
      )}
    </div>
  );
}
