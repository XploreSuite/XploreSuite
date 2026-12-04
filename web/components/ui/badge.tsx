// SPDX-License-Identifier: AGPL-3.0-only
import * as React from "react";
import { cn } from "@/lib/cn";

export type BadgeVariant = "default" | "secondary" | "outline" | "destructive" | "success" | "warning" | "info" | "count";

/** Each variant is one tone of the library's one pill (styles/data.css .xs-badge). */
const TONE: Record<BadgeVariant, string> = {
  default: "info",
  info: "info",
  secondary: "neutral",
  outline: "outline",
  destructive: "bad",
  success: "ok",
  warning: "warn",
  count: "count",
};

export interface BadgeProps extends React.HTMLAttributes<HTMLSpanElement> {
  variant?: BadgeVariant;
  /** A status dot before the text (shown where the theme draws one: not in Friendly Rounded). */
  dot?: boolean;
}

/**
 * A short status or count: the mock's .badge / .count (styles/data.css .xs-badge). Its text is its
 * accessible content: never colour alone. For a status with its dot use StatusPill; for a category
 * label use Tag; for a count beside a heading use Count (all in ./status-pill).
 */
function Badge({ className, variant = "default", dot, ...props }: BadgeProps) {
  return (
    <span
      data-slot="badge"
      data-variant={variant}
      data-tone={TONE[variant]}
      data-dot={dot ? "" : undefined}
      className={cn("xs-badge", className)}
      {...props}
    />
  );
}

export { Badge };
