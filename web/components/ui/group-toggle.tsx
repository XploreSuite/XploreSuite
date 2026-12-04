// SPDX-License-Identifier: AGPL-3.0-only
import * as React from "react";
import { cn } from "@/lib/cn";

export interface GroupToggleProps extends Omit<React.ButtonHTMLAttributes<HTMLButtonElement>, "children"> {
  /** Whether the group's rows show (aria-expanded). */
  expanded: boolean;
  /** The chevron (or other glyph) before the title; give it className="xs-ic". */
  icon?: React.ReactNode;
  /** md: a section title ("Unread"); sm: a date group in a dense list ("Today"), muted until hovered. */
  size?: "sm" | "md";
  children: React.ReactNode;
}

/**
 * The button of a group header that folds the group's rows away and opens them again
 * (styles/toolbars.css .xs-group-toggle): a chevron and the group's title, cut with an ellipsis.
 */
const GroupToggle = React.forwardRef<HTMLButtonElement, GroupToggleProps>(
  ({ expanded, icon, size = "md", type = "button", className, children, ...props }, ref) => (
    <button
      ref={ref}
      type={type}
      data-slot="group-toggle"
      data-size={size}
      aria-expanded={expanded}
      className={cn("xs-group-toggle", className)}
      {...props}
    >
      {icon}
      <span className="xs-group-toggle-label">{children}</span>
    </button>
  ),
);
GroupToggle.displayName = "GroupToggle";

export { GroupToggle };
