// SPDX-License-Identifier: AGPL-3.0-only
import * as React from "react";
import { cn } from "@/lib/cn";

export type BadgeVariant = "default" | "secondary" | "outline" | "destructive" | "success" | "warning";

const VARIANTS: Record<BadgeVariant, string> = {
  default: "border-transparent bg-(--xs-c-sel) text-(--xs-c-link)",
  secondary: "border-transparent bg-(--xs-c-surface2) text-(--xs-c-text)",
  outline: "border-(--xs-c-ctrl) text-(--xs-c-text)",
  destructive: "border-transparent bg-(--xs-c-bad-bg) text-(--xs-c-bad-fg)",
  success: "border-transparent bg-(--xs-c-ok-bg) text-(--xs-c-ok-fg)",
  warning: "border-transparent bg-(--xs-c-warn-bg) text-(--xs-c-warn-fg)",
};

export interface BadgeProps extends React.HTMLAttributes<HTMLSpanElement> {
  variant?: BadgeVariant;
}

/** A short status or count. Its text is its accessible content: never colour alone. */
function Badge({ className, variant = "default", ...props }: BadgeProps) {
  return (
    <span
      data-slot="badge"
      data-variant={variant}
      className={cn(
        "inline-flex w-fit shrink-0 items-center gap-1 whitespace-nowrap rounded-(--xs-r-badge) border px-2 py-0.5 text-xs font-semibold [&_svg]:size-3",
        VARIANTS[variant],
        className
      )}
      {...props}
    />
  );
}

export { Badge };
