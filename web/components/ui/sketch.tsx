// SPDX-License-Identifier: AGPL-3.0-only
//
// Sketches (styles/sketch.css): tiny drawings of the app that show what a setting does before it is
// applied: an accessibility preset's effect, a layout. A sketch is a picture: put it inside an element
// with aria-hidden, and say the same thing in words beside it. Sizes are px on purpose (the drawing
// keeps its proportions at any text size); colours come from the theme.
//
//   <SketchFrame className="flex-col p-1.5">
//     <SketchRow focus="thick" className="gap-1.5 px-1"><SketchDot size={10} /><SketchBar width={40} tone="strong" thick /></SketchRow>
//   </SketchFrame>
//
// Layout inside a sketch (flex direction, gaps, padding, absolute placement) is the caller's, with
// layout utilities; the parts set only their look.
import * as React from "react";
import { cn } from "@/lib/cn";

type SpanProps = Omit<React.HTMLAttributes<HTMLSpanElement>, "children"> & { children?: React.ReactNode };

export interface SketchFrameProps extends SpanProps {
  /** As wide as its container and 128 px tall: a whole screen (a layout) rather than one detail. */
  wide?: boolean;
  /** The second surface instead of the page (a canvas the drawing's cards sit on). */
  ground?: "sunken";
}

/** The drawing's frame: 104 x 68 px, the page ground, a hairline border. */
export function SketchFrame({ wide, ground, className, ...props }: SketchFrameProps) {
  return <span data-slot="sketch" className={cn("xs-sketch", className)} data-wide={wide ? "" : undefined} data-ground={ground} {...props} />;
}

export interface SketchBarProps extends SpanProps {
  /** px or a percentage of the row. */
  width: number | string;
  /** soft (default): a muted line; strong: a line of text; accent: a link; lit: a lit tab's title. */
  tone?: "soft" | "strong" | "accent" | "lit";
  /** 4px instead of 3px (bigger text). */
  thick?: boolean;
  /** Takes the room left in its row. */
  grow?: boolean;
}

/** A line of text, drawn as a bar. */
export function SketchBar({ width, tone = "soft", thick, grow, className, style, ...props }: SketchBarProps) {
  return (
    <span
      className={cn("xs-sketch-bar", className)}
      data-tone={tone === "soft" ? undefined : tone}
      data-thick={thick ? "" : undefined}
      data-grow={grow ? "" : undefined}
      style={{ width, ...style }}
      {...props}
    />
  );
}

/** An avatar (soft) or a marker (accent), size x size px. */
export function SketchDot({ size = 8, tone = "soft", className, style, ...props }: SpanProps & { size?: number; tone?: "soft" | "accent" }) {
  return <span className={cn("xs-sketch-dot", className)} data-tone={tone === "accent" ? "accent" : undefined} style={{ width: size, height: size, ...style }} {...props} />;
}

export interface SketchRowProps extends SpanProps {
  /** The selection fill (the row the screen reader is on, the open message). */
  selected?: boolean;
  /** The theme's focus outline: inset (a focused row) or thick (the low-vision preset's outline). */
  focus?: "inset" | "thick";
  /** A hairline under the row (the last one in its group has none), square corners: a mail list. */
  rule?: boolean;
  /** Rounded at the end only, square at the start: an open folder in a sidebar of pills. */
  pill?: "end";
}

/** A list row. */
export function SketchRow({ selected, focus, rule, pill, className, ...props }: SketchRowProps) {
  return (
    <span
      className={cn("xs-sketch-row", className)}
      data-sel={selected ? "" : undefined}
      data-focus={focus}
      data-rule={rule ? "" : undefined}
      data-pill={pill}
      {...props}
    />
  );
}

/** An underlined link: put a SketchBar tone="accent" inside. */
export function SketchLink({ className, ...props }: SpanProps) {
  return <span className={cn("xs-sketch-link", className)} {...props} />;
}

export interface SketchPanelProps extends SpanProps {
  /** A side column (end) or a strip (bottom) with its hairline, square corners. */
  edge?: "end" | "bottom";
  /** A floating panel (a toast): hairline border and the popover shadow. */
  raised?: boolean;
  /** The page ground with a hairline instead of the second surface: a card or a field on a canvas. */
  ground?: "page";
  /** The theme's search-field rounding (a pill in the rounded themes): a search field. */
  pill?: boolean;
}

/** A solid panel on the second surface: an image placeholder, a side column, a strip, a toast. */
export function SketchPanel({ edge, raised, ground, pill, className, ...props }: SketchPanelProps) {
  return (
    <span
      className={cn("xs-sketch-panel", className)}
      data-edge={edge}
      data-raised={raised ? "" : undefined}
      data-ground={ground}
      data-pill={pill ? "" : undefined}
      {...props}
    />
  );
}

/** A button: solid (the primary action, Compose) or soft (a tinted one). Its size is the caller's. */
export function SketchButton({ tone = "solid", className, ...props }: SpanProps & { tone?: "solid" | "soft" }) {
  return <span className={cn("xs-sketch-btn", className)} data-tone={tone === "soft" ? "soft" : undefined} {...props} />;
}

/** A browser tab lit in the primary colour (the tab title flashes instead of a sound). */
export function SketchTab({ className, ...props }: SpanProps) {
  return <span className={cn("xs-sketch-tab", className)} {...props} />;
}

/** A text sample: large (big bold "Aa") or dyslexia (the dyslexia preset's font and letter spacing). */
export function SketchSample({ kind, className, ...props }: SpanProps & { kind: "large" | "dyslexia" }) {
  return <span className={cn("xs-sketch-sample", className)} data-kind={kind} {...props} />;
}

export interface SketchIconProps extends SpanProps {
  /** px; the icon fills it. */
  size: number;
  /** muted (default), accent, strong (the text colour), faint (muted, lighter). */
  tone?: "muted" | "accent" | "strong" | "faint";
  /** Fill the icon with the page ground (a pointer drawn over the page). */
  filled?: boolean;
}

/** An icon at a fixed px size. */
export function SketchIcon({ size, tone = "muted", filled, className, style, ...props }: SketchIconProps) {
  return (
    <span
      className={cn("xs-sketch-ic", className)}
      data-tone={tone === "muted" ? undefined : tone}
      data-fill={filled ? "" : undefined}
      style={{ width: size, height: size, ...style }}
      {...props}
    />
  );
}

/** An icon on a solid disc in the text colour (a pause button over a picture). */
export function SketchBadge({ size, className, style, ...props }: SpanProps & { size: number }) {
  return <span className={cn("xs-sketch-badge", className)} style={{ width: size, height: size, ...style }} {...props} />;
}
