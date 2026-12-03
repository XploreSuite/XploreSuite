/*
 * SPDX-FileCopyrightText: 2026 XploreSuite contributors
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { useId, useState, type ReactNode } from 'react';
import { useTranslation } from '@admin/i18n';
import { Download, History, Info, Loader2, Pause, Play, Square, Trash2, TriangleAlert } from '@/components/icons';
import { Button } from '@/components/ui/button';
import { formatNumber } from '@admin/lib/format';
import { cn } from '@admin/lib/utils';
import { XS_NS } from '@admin/features/xsDashboard/xsI18n';
import { ErrorPanel } from '@admin/features/xsDashboard/components/ErrorPanel';
import { EMPTY_FILTERS, type TraceFilters } from './filters';
import { MAX_EVENTS, mergeEvents } from './traceState';
import { downloadJson, exportFileName } from './exportFile';
import { eventKey } from './types';
import { useLiveTrace } from './useLiveTrace';
import { ConnectionStatus } from './components/ConnectionStatus';
import { TraceFilterForm } from './components/TraceFilterForm';
import { TraceEventRow } from './components/TraceEventRow';

function Notice({ tone, children }: { tone: 'info' | 'warning'; children: ReactNode }) {
  const Icon = tone === 'warning' ? TriangleAlert : Info;
  return (
    <p
      className={cn(
        'flex items-start gap-2 rounded-xl px-3.5 py-2.5 text-sm',
        tone === 'warning' ? 'bg-warning-soft text-warning' : 'bg-info-soft text-info',
      )}
    >
      <Icon aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
      <span>{children}</span>
    </p>
  );
}

export function LiveTracingPage() {
  const { t } = useTranslation(XS_NS);
  const { state, start, stop, pause, resume, clear, loadRecent, recent } = useLiveTrace();
  const [draft, setDraft] = useState<TraceFilters>(EMPTY_FILTERS);
  const [applied, setApplied] = useState<TraceFilters>(EMPTY_FILTERS);
  const listHeadingId = useId();
  const [expanded, setExpanded] = useState<ReadonlySet<string>>(() => new Set());

  const active = state.connection === 'connecting' || state.connection === 'live';
  const held = state.events.length + state.pending.length;

  const applyFilters = (filters: TraceFilters) => {
    setApplied(filters);
    setDraft(filters);
    if (active) start(filters);
  };

  const toggle = (key: string) =>
    setExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });

  const exportEvents = () => {
    const { events } = mergeEvents(state.events, state.pending, Number.MAX_SAFE_INTEGER);
    downloadJson(exportFileName(new Date()), events);
  };

  const newestFirst = [...state.events].reverse();

  return (
    <div className="space-y-4 pb-6">
      <div className="space-y-1 px-1 pb-1 pt-3">
        <h1 className="page-title">{t('xsTrace.title')}</h1>
        <p className="text-sm text-muted-foreground">{t('xsTrace.subtitle')}</p>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div role="toolbar" aria-label={t('xsTrace.actions.label')} className="flex flex-wrap items-center gap-2">
          {active ? (
            <Button type="button" variant="outline" onClick={stop}>
              <Square aria-hidden="true" />
              {t('xsTrace.actions.stop')}
            </Button>
          ) : (
            <Button type="button" onClick={() => start(applied)}>
              <Play aria-hidden="true" />
              {t('xsTrace.actions.start')}
            </Button>
          )}
          {state.paused ? (
            <Button type="button" variant="outline" onClick={resume}>
              <Play aria-hidden="true" />
              {state.pendingCount > 0
                ? t('xsTrace.actions.resumeCount', { count: state.pendingCount })
                : t('xsTrace.actions.resume')}
            </Button>
          ) : (
            <Button type="button" variant="outline" onClick={pause} disabled={!active}>
              <Pause aria-hidden="true" />
              {t('xsTrace.actions.pause')}
            </Button>
          )}
          <Button type="button" variant="outline" onClick={() => void loadRecent(applied)} disabled={recent.loading}>
            {recent.loading ? (
              <Loader2 aria-hidden="true" className="motion-safe:animate-spin" />
            ) : (
              <History aria-hidden="true" />
            )}
            {t('xsTrace.actions.loadRecent')}
          </Button>
          <Button type="button" variant="ghost" onClick={clear} disabled={held === 0}>
            <Trash2 aria-hidden="true" />
            {t('xsTrace.actions.clear')}
          </Button>
          <Button type="button" variant="ghost" onClick={exportEvents} disabled={held === 0}>
            <Download aria-hidden="true" />
            {t('xsTrace.actions.export')}
          </Button>
        </div>
        <ConnectionStatus state={state} onReconnect={() => start(applied)} />
      </div>

      <TraceFilterForm draft={draft} applied={applied} live={active} onChange={setDraft} onApply={applyFilters} />

      {recent.error && (
        <ErrorPanel
          compact
          title={t('xsTrace.error.recent')}
          message={recent.error}
          onRetry={() => void loadRecent(applied)}
          retrying={recent.loading}
        />
      )}
      {state.paused && <Notice tone="warning">{t('xsTrace.notice.paused', { count: state.pendingCount })}</Notice>}
      {state.serverDropped > 0 && (
        <Notice tone="warning">{t('xsTrace.notice.lagged', { count: state.serverDropped })}</Notice>
      )}
      {recent.dropped > 0 && (
        <Notice tone="info">{t('xsTrace.notice.recentDropped', { count: recent.dropped })}</Notice>
      )}

      <section aria-labelledby={listHeadingId} className="tile overflow-hidden">
        <div className="flex flex-wrap items-baseline justify-between gap-2 border-b px-4 py-3">
          <h2 id={listHeadingId} className="section-title">
            {t('xsTrace.list.title')}
          </h2>
          <p className="text-xs text-muted-foreground">
            {t('xsTrace.list.count', { count: state.events.length, max: formatNumber(MAX_EVENTS) })}
            {state.evicted > 0 && ` ${t('xsTrace.list.evicted', { count: state.evicted })}`}
          </p>
        </div>
        {newestFirst.length === 0 ? (
          <p className="px-4 py-10 text-center text-sm text-muted-foreground">
            {active ? t('xsTrace.list.waiting') : t('xsTrace.list.empty')}
          </p>
        ) : (
          <ol aria-label={t('xsTrace.list.label')} className="max-h-[70vh] overflow-y-auto">
            {newestFirst.map((event) => {
              const key = eventKey(event);
              return (
                <TraceEventRow key={key} event={event} expanded={expanded.has(key)} onToggle={() => toggle(key)} />
              );
            })}
          </ol>
        )}
      </section>
    </div>
  );
}
