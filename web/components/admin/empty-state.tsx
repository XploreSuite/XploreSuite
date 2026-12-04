// SPDX-License-Identifier: AGPL-3.0-only
import type { ReactNode } from 'react';
import type { AppIcon } from '@/components/icons';
import { EmptyState as UiEmptyState } from '@/components/ui/empty-state';

interface EmptyStateProps {
  icon?: AppIcon;
  title: ReactNode;
  hint?: ReactNode;
  action?: ReactNode;
  className?: string;
}

/**
 * A list with nothing in it, with what to do about that. A thin wrapper over the library's EmptyState
 * (components/ui/empty-state.tsx), compact, keeping the admin pages' hint/action API.
 */
export function EmptyState({ icon, title, hint, action, className }: EmptyStateProps) {
  return <UiEmptyState compact icon={icon} title={title} description={hint} actions={action} className={className} />;
}
