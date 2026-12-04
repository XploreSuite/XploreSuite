// SPDX-License-Identifier: AGPL-3.0-only
import * as React from "react";
import { cn } from "@/lib/cn";

export type TextSize = "xs" | "sm" | "md" | "lg";
export type TextTone = "default" | "muted" | "subtle" | "primary" | "bad" | "ok" | "warn" | "info" | "inherit";
export type TextWeight = "regular" | "medium" | "semibold" | "bold";

export interface TextProps extends React.HTMLAttributes<HTMLElement> {
  /** xs: 12px meta (times, captions); sm: the theme's text size less 1px (secondary lines); md: the
   *  theme's text size; lg: a small heading line. Omit to inherit the size around it. */
  size?: TextSize;
  /** Colour role from the theme. Omit (or "inherit") to keep the colour around it. */
  tone?: TextTone;
  weight?: TextWeight;
  /** Tabular figures (times, counts, sizes). */
  numeric?: boolean;
  /** One line, cut with an ellipsis. */
  truncate?: boolean;
  /** The theme's mono font (a verification code, an address in a warning). */
  mono?: boolean;
  /** With as="time": the machine-readable date. */
  dateTime?: string;
  /** The element to render. Default span. */
  as?: "span" | "p" | "div" | "small" | "strong" | "label" | "time" | "h2" | "h3" | "h4" | "dt" | "dd" | "li";
}

/**
 * A run of text in one of the theme's text roles (styles/base.css .xs-text): size, tone and weight as
 * data attributes, so a screen never sets its own font size, weight or text colour. For headings in
 * the display font use the `.xs-heading` role; for links `.xs-link`.
 */
const Text = React.forwardRef<HTMLElement, TextProps>(function Text(
  { size, tone, weight, numeric, truncate, mono, as = "span", className, ...props },
  ref,
) {
  const C = as as "span";
  return (
    <C
      ref={ref as React.Ref<HTMLSpanElement>}
      data-slot="text"
      data-size={size}
      data-tone={tone && tone !== "inherit" ? tone : undefined}
      data-weight={weight}
      data-numeric={numeric ? "" : undefined}
      data-truncate={truncate ? "" : undefined}
      data-mono={mono ? "" : undefined}
      className={cn("xs-text", className)}
      {...props}
    />
  );
});

export { Text };
