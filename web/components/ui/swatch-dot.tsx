// SPDX-License-Identifier: AGPL-3.0-only
import * as React from "react";
import { cn } from "@/lib/cn";

export interface SwatchDotProps extends Omit<React.HTMLAttributes<HTMLSpanElement>, "color"> {
  /**
   * The user's colour, as a CSS colour value (a classification label's `#rrggbb`). It is data, never
   * the screen's look: it reaches the library as --xs-swatch.
   */
  color?: string;
  /**
   * Or the user's tag palette class (stores/settings-store.ts KEYWORD_PALETTE `dot`, or a custom
   * colour's generated class): the library's own colour then steps back to it.
   */
  paletteClassName?: string;
  /** No colour: a dashed ring ("No label"). */
  empty?: boolean;
  /**
   * The colour as a ring, not a fill: something in that colour that is off or not happening (a
   * cancelled or declined event). Takes `color`; a palette class draws a fill, so it stays one.
   */
  ring?: boolean;
  /** sm 10px, md 12px (default), lg 14px (touch rows). */
  size?: "sm" | "md" | "lg";
  /** bar: a 4px strip across its container in the colour (the accent along an event's top edge). */
  shape?: "dot" | "bar";
}

/**
 * A round mark in a colour the user picked (styles/pickers.css .xs-dot): a tag or label in a picker
 * row. Decorative: the row's text names the choice, never the colour alone.
 */
const SwatchDot = React.forwardRef<HTMLSpanElement, SwatchDotProps>(function SwatchDot(
  { color, paletteClassName, empty, ring, size = "md", shape = "dot", className, style, ...props },
  ref,
) {
  const palette = !empty && !!paletteClassName;
  return (
    <span
      ref={ref}
      aria-hidden="true"
      data-slot="swatch-dot"
      data-size={size === "md" ? undefined : size}
      data-shape={shape === "bar" ? "bar" : undefined}
      data-palette={palette ? "" : undefined}
      data-empty={empty ? "" : undefined}
      data-ring={ring && !empty && !palette ? "" : undefined}
      className={cn("xs-dot", palette && paletteClassName, className)}
      style={!empty && !palette && color ? ({ "--xs-swatch": color, ...style } as React.CSSProperties) : style}
      {...props}
    />
  );
});

export { SwatchDot };
