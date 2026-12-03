/*
 * SPDX-FileCopyrightText: 2026 XploreSuite contributors
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { useId } from 'react';
import { useTranslation } from '@admin/i18n';
import { ChevronRight } from '@/components/icons';
import { CopyButton } from '@admin/components/common/CopyButton';
import { formatDateTime, formatTime } from '@admin/lib/format';
import { cn } from '@admin/lib/utils';
import { XS_NS } from '@admin/features/xsDashboard/xsI18n';
import type { TraceEvent } from '../types';

const LEVEL_TONE: Record<string, string> = {
  error: 'bg-destructive-soft text-destructive',
  warn: 'bg-warning-soft text-warning',
  info: 'bg-info-soft text-info',
};

export function LevelBadge({ level }: { level: string }) {
  return (
    <span
      className={cn(
        'inline-flex h-5 min-w-12 items-center justify-center rounded-full px-1.5 text-[11px] font-semibold uppercase',
        LEVEL_TONE[level] ?? 'bg-muted text-muted-foreground',
      )}
    >
      {level}
    </span>
  );
}

function displayValue(value: unknown): string {
  if (typeof value === 'string') return value;
  if (value === null || value === undefined) return String(value);
  if (typeof value === 'number' || typeof value === 'boolean') return String(value);
  try {
    return JSON.stringify(value);
  } catch {
    return String(value);
  }
}

const HIGHLIGHT_KEYS = ['accountName', 'accountId', 'remoteIp', 'ip'];

function highlights(event: TraceEvent): string[] {
  const out: string[] = [];
  for (const key of HIGHLIGHT_KEYS) {
    const value = event.keys[key] ?? event.span?.keys[key];
    if (value !== undefined && value !== null && value !== '') out.push(displayValue(value));
  }
  return [...new Set(out)];
}

function KeyList({ keys, label }: { keys: Record<string, unknown>; label: string }) {
  const { t } = useTranslation(XS_NS);
  const entries = Object.entries(keys);
  if (entries.length === 0) return <p className="text-xs text-muted-foreground">{t('xsTrace.row.noKeys')}</p>;
  return (
    <dl aria-label={label} className="grid grid-cols-[minmax(7rem,auto)_minmax(0,1fr)] gap-x-4 gap-y-1 text-xs">
      {entries.map(([key, value]) => (
        <div key={key} className="contents">
          <dt className="font-mono text-muted-foreground">{key}</dt>
          <dd className="whitespace-pre-wrap break-words font-mono">{displayValue(value)}</dd>
        </div>
      ))}
    </dl>
  );
}

interface TraceEventRowProps {
  event: TraceEvent;
  expanded: boolean;
  onToggle: () => void;
}

export function TraceEventRow({ event, expanded, onToggle }: TraceEventRowProps) {
  const { t } = useTranslation(XS_NS);
  const detailsId = useId();
  const ms = event.ts * 1000;
  const extra = highlights(event);

  return (
    <li className="border-b last:border-b-0 [content-visibility:auto] [contain-intrinsic-size:auto_2.5rem]">
      <button
        type="button"
        aria-expanded={expanded}
        aria-controls={expanded ? detailsId : undefined}
        onClick={onToggle}
        className="grid w-full grid-cols-[auto_auto_auto_minmax(0,1fr)] items-center gap-x-3 px-3 py-2 text-left text-sm outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
      >
        <ChevronRight
          aria-hidden="true"
          className={cn('size-3.5 text-muted-foreground motion-safe:transition-transform', expanded && 'rotate-90')}
        />
        <time dateTime={new Date(ms).toISOString()} className="font-mono text-xs tabular-nums text-muted-foreground">
          {formatTime(ms, { seconds: true })}
        </time>
        <LevelBadge level={event.level} />
        <span className="flex min-w-0 flex-wrap items-baseline gap-x-2">
          <span className="font-mono text-xs font-semibold">{event.type}</span>
          <span className="min-w-0 truncate">{event.text}</span>
          {extra.length > 0 && (
            <span className="truncate font-mono text-xs text-muted-foreground">{extra.join(' · ')}</span>
          )}
        </span>
      </button>
      {expanded && (
        <div id={detailsId} className="space-y-3 border-t bg-muted/40 px-4 py-3 sm:pl-10">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs text-muted-foreground">
              {t('xsTrace.row.meta', { id: event.id, node: event.node, time: formatDateTime(ms, 'medium') })}
            </p>
            <CopyButton value={JSON.stringify(event, null, 2)} label={t('xsTrace.row.json')} showText size="sm" />
          </div>
          <div className="space-y-1.5">
            <h4 className="text-xs font-semibold">{t('xsTrace.row.keys')}</h4>
            <KeyList keys={event.keys} label={t('xsTrace.row.keys')} />
          </div>
          {event.span && (
            <div className="space-y-1.5">
              <h4 className="text-xs font-semibold">
                {t('xsTrace.row.span')} <span className="font-mono font-normal">{event.span.type}</span>
              </h4>
              <KeyList keys={event.span.keys} label={t('xsTrace.row.spanKeys')} />
            </div>
          )}
        </div>
      )}
    </li>
  );
}
