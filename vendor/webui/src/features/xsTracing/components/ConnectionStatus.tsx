/*
 * SPDX-FileCopyrightText: 2026 XploreSuite contributors
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { useTranslation } from 'react-i18next';
import {
  CircleDot,
  CircleStop,
  LoaderCircle,
  Pause,
  Radio,
  RotateCw,
  TriangleAlert,
  type LucideIcon,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { XS_NS } from '@/features/xsDashboard/xsI18n';
import { MAX_RECONNECTS, type TraceState } from '../traceState';

interface ConnectionStatusProps {
  state: TraceState;
  onReconnect: () => void;
}

export function ConnectionStatus({ state, onReconnect }: ConnectionStatusProps) {
  const { t } = useTranslation(XS_NS);

  let Icon: LucideIcon;
  let tone: string;
  let text: string;
  let spin = false;
  switch (state.connection) {
    case 'idle':
      Icon = CircleDot;
      tone = 'bg-muted text-muted-foreground';
      text = t('xsTrace.status.idle');
      break;
    case 'connecting':
      Icon = LoaderCircle;
      spin = true;
      tone = state.attempt > 0 ? 'bg-warning-soft text-warning' : 'bg-muted text-muted-foreground';
      text =
        state.attempt > 0
          ? t('xsTrace.status.reconnecting', { attempt: state.attempt, max: MAX_RECONNECTS })
          : t('xsTrace.status.connecting');
      break;
    case 'live':
      if (state.paused) {
        Icon = Pause;
        tone = 'bg-warning-soft text-warning';
        text = t('xsTrace.status.paused', { count: state.pendingCount });
      } else {
        Icon = Radio;
        tone = 'bg-success-soft text-success';
        text = state.node !== null ? t('xsTrace.status.liveNode', { node: state.node }) : t('xsTrace.status.live');
      }
      break;
    case 'ended':
      Icon = CircleStop;
      tone = 'bg-muted text-muted-foreground';
      text =
        state.endReason === 'stopped'
          ? t('xsTrace.status.stopped')
          : state.endReason === 'max-duration'
            ? t('xsTrace.status.endedMax')
            : t('xsTrace.status.ended', { reason: state.endReason ?? '' });
      break;
    case 'error':
      Icon = TriangleAlert;
      tone = 'bg-destructive-soft text-destructive';
      text = t('xsTrace.status.error', { message: state.error?.message ?? '' });
      break;
  }

  const canReconnect =
    (state.connection === 'error' && state.error?.kind !== 'forbidden') ||
    (state.connection === 'ended' && state.endReason !== 'stopped');

  return (
    <div className="flex flex-wrap items-center gap-2">
      <div
        role="status"
        aria-live="polite"
        aria-atomic="true"
        className={cn(
          'inline-flex min-h-8 max-w-full items-center gap-2 rounded-full px-3 py-1 text-sm font-medium',
          tone,
        )}
      >
        <Icon aria-hidden="true" className={cn('size-4 shrink-0', spin && 'motion-safe:animate-spin')} />
        <span className="min-w-0 break-words">{text}</span>
      </div>
      {canReconnect && (
        <Button type="button" variant="outline" size="sm" onClick={onReconnect}>
          <RotateCw aria-hidden="true" />
          {t('xsTrace.actions.reconnect')}
        </Button>
      )}
    </div>
  );
}
