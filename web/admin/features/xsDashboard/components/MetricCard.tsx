/*
 * SPDX-FileCopyrightText: 2026 XploreSuite contributors
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { useTranslation } from '@admin/i18n';
import { ArrowDown, ArrowUp, Minus } from '@/components/icons';
import { cn } from '@admin/lib/utils';
import { XS_NS } from '../xsI18n';
import { computeChange, type Change } from '../metrics';
import { formatChange, formatMetricValue } from '../format';
import type { MetricDef, Trend } from '../catalogue';
import type { MetricSummary, RangeId } from '../types';
import { rangeLabel } from '../xsLabels';

function changeTone(change: Change, trend: Trend): string {
  if ((change.kind !== 'up' && change.kind !== 'down') || trend === 'neutral') return 'text-muted-foreground';
  const good = (change.kind === 'up') === (trend === 'upGood');
  return good ? 'text-success' : 'text-destructive';
}

interface MetricCardProps {
  def: MetricDef;
  label: string;
  summary: MetricSummary | undefined;
  range: RangeId;
  /** Context value ("of 16 GB"), already formatted. */
  of?: string;
  className?: string;
}

export function MetricCard({ def, label, summary, range, of, className }: MetricCardProps) {
  const { t } = useTranslation(XS_NS);
  const current = summary?.current ?? null;
  const change = computeChange(current, summary?.previous);
  const value = formatMetricValue(current, def.unit);
  const counter = def.kind === 'counter';
  const caption = counter ? rangeLabel(t, range, 'total') : t('xsDash.card.now');
  const against = rangeLabel(t, range, counter ? 'previous' : 'start');

  let changeText: string;
  let srText: string;
  switch (change.kind) {
    case 'none':
      changeText = t('xsDash.change.noEarlier');
      srText = changeText;
      break;
    case 'same':
      changeText = t('xsDash.change.same', { against });
      srText = changeText;
      break;
    default:
      changeText = formatChange(change, def.unit);
      srText =
        change.kind === 'up'
          ? t('xsDash.change.upBy', { amount: changeText, against })
          : t('xsDash.change.downBy', { amount: changeText, against });
  }
  const Icon = change.kind === 'up' ? ArrowUp : change.kind === 'down' ? ArrowDown : Minus;

  return (
    <div className={cn('tile flex min-w-0 flex-col gap-1 p-4', className)}>
      <h3 className="truncate text-[13px] font-medium text-muted-foreground" title={label}>
        {label}
      </h3>
      <p className="font-display text-2xl font-bold leading-tight tabular-nums">
        {value}
        {of && (
          <span className="ml-1.5 text-sm font-medium text-muted-foreground">{t('xsDash.card.of', { total: of })}</span>
        )}
      </p>
      <p className="text-xs text-muted-foreground">{caption}</p>
      <p className={cn('mt-auto flex items-start gap-1 pt-1 text-xs font-medium', changeTone(change, def.trend))}>
        <Icon aria-hidden="true" className="mt-px size-3.5 shrink-0" />
        <span aria-hidden="true">
          {change.kind === 'up' || change.kind === 'down'
            ? t('xsDash.change.vs', { amount: changeText, against })
            : changeText}
        </span>
        <span className="sr-only">{srText}</span>
      </p>
    </div>
  );
}
