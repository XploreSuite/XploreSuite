/*
 * SPDX-FileCopyrightText: 2026 XploreSuite contributors
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { useTranslation } from '@admin/i18n';
import { RotateCw, TriangleAlert } from '@/components/icons';
import { Button } from '@/components/ui/button';
import { cn } from '@admin/lib/utils';
import { XS_NS } from '../xsI18n';

interface ErrorPanelProps {
  title: string;
  message: string;
  onRetry?: () => void;
  retrying?: boolean;
  retryLabel?: string;
  compact?: boolean;
}

export function ErrorPanel({ title, message, onRetry, retrying, retryLabel, compact }: ErrorPanelProps) {
  const { t } = useTranslation(XS_NS);
  return (
    <div
      role="alert"
      className={cn(
        'flex flex-wrap items-start gap-3 rounded-xl bg-destructive-soft text-destructive',
        compact ? 'px-4 py-3' : 'p-4',
      )}
    >
      <TriangleAlert aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
      <div className="min-w-0 flex-1 space-y-0.5">
        <p className="text-sm font-semibold">{title}</p>
        <p className="break-words text-sm">{message}</p>
      </div>
      {onRetry && (
        <Button type="button" variant="outline" size="sm" onClick={onRetry} disabled={retrying}>
          <RotateCw aria-hidden="true" className={cn(retrying && 'motion-safe:animate-spin')} />
          {retryLabel ?? t('xsCommon.retry')}
        </Button>
      )}
    </div>
  );
}
