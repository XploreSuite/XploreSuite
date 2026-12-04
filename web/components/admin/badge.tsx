// SPDX-License-Identifier: AGPL-3.0-only
import type { ReactNode } from 'react';
import { Badge as UiBadge, type BadgeVariant } from '@/components/ui/badge';

export type BadgeTone = 'success' | 'warning' | 'danger' | 'info' | 'muted' | 'accent';

// One pill in the whole app: this is a thin wrapper over the library's Badge (components/ui/badge.tsx,
// styles/data.css .xs-badge), keeping the admin pages' tone/icon API.
const VARIANT: Record<BadgeTone, BadgeVariant> = {
  success: 'success',
  warning: 'warning',
  danger: 'destructive',
  info: 'info',
  muted: 'secondary',
  accent: 'default',
};

interface BadgeProps {
  tone?: BadgeTone;
  icon?: ReactNode;
  children: ReactNode;
  title?: string;
  className?: string;
}

/** A small label next to a name: a state, a source, a count. */
export function Badge({ tone = 'muted', icon, children, title, className }: BadgeProps) {
  return (
    <UiBadge variant={VARIANT[tone]} title={title} className={className}>
      {icon}
      {children}
    </UiBadge>
  );
}
