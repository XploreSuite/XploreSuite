'use client';

import { useTranslations } from 'next-intl';
import { ArrowDown } from '@/components/icons';
import type { Email } from '@/lib/jmap/types';
import { emailPriority } from '@/lib/message-priority';
import { Badge } from '@/components/ui/badge';

/**
 * "High importance" / "Low importance" on a received message whose
 * X-Priority or Importance header says so (#1809). Normal shows nothing.
 */
export function ImportanceChip({ email, className }: { email: Pick<Email, 'headers' | 'priority'>; className?: string }) {
  const t = useTranslations('email_list');
  const priority = emailPriority(email);
  if (priority === 'normal') return null;
  const high = priority === 'high';
  return (
    <Badge
      data-testid="importance-chip"
      data-priority={priority}
      variant={high ? 'destructive' : 'secondary'}
      className={className}
    >
      {high
        ? <span aria-hidden="true">!</span>
        : <ArrowDown className="xs-ic" aria-hidden="true" />}
      {t(high ? 'high_importance' : 'low_importance')}
    </Badge>
  );
}
