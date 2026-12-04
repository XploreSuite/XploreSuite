// SPDX-License-Identifier: AGPL-3.0-only
import type { ReactNode } from "react";
import type { AppIcon } from "@/components/icons";
import { cn } from "@/lib/cn";

export interface EmptyStateProps {
  /** Drawn in a soft tile (the selection tint, primary-coloured glyph) above the title. */
  icon?: AppIcon;
  title: ReactNode;
  /** One line under the title: what will appear here and how it gets here. */
  description?: ReactNode;
  /**
   * The single most useful first action as `<Button variant="primary" size="sm">`; at most a second,
   * quieter one (Clear search) as `<Button variant="secondary" size="sm">`.
   */
  actions?: ReactNode;
  /** Less padding and a smaller tile, for a narrow pane or a popover. */
  compact?: boolean;
  /** Heading level of the title. Default 3. */
  level?: 2 | 3 | 4;
  className?: string;
}

/**
 * A list or pane with nothing in it (styles/data.css .xs-empty), in the brand voice: say what will
 * appear here, how it gets here, and offer one first action ("Your inbox is empty. New mail appears
 * here."). Icon in a soft tile, title in the display font, one muted line, the action.
 */
export function EmptyState({ icon: Icon, title, description, actions, compact = false, level = 3, className }: EmptyStateProps) {
  const H = `h${level}` as "h3";
  return (
    <div data-slot="empty-state" data-compact={compact ? "" : undefined} className={cn("xs-empty", className)}>
      <div className="xs-empty-inner">
        {Icon && (
          <div className="xs-empty-icon">
            <Icon aria-hidden="true" />
          </div>
        )}
        <H className="xs-empty-title">{title}</H>
        {description && <p className="xs-empty-desc">{description}</p>}
        {actions && <div className="xs-empty-actions">{actions}</div>}
      </div>
    </div>
  );
}
