// SPDX-License-Identifier: AGPL-3.0-only
import * as React from "react";
import { cn } from "@/lib/cn";
import { X } from "@/components/icons";
import { Badge } from "./badge";

export type StatusTone = "ok" | "warn" | "bad" | "neutral" | "info";

const VARIANT = { ok: "success", warn: "warning", bad: "destructive", neutral: "secondary", info: "info" } as const;

export interface StatusPillProps extends React.HTMLAttributes<HTMLSpanElement> {
  /** ok: in stock, paid, delivered; warn: price up, due soon; bad: short, overdue, failed; info; neutral: draft. */
  tone?: StatusTone;
  /** Hide the dot (it is decorative: the word carries the status). Default: shown where the theme draws it. */
  dot?: boolean;
}

/**
 * A status in a pill with a dot (the mock's .badge .ok/.warn/.bad): always a word ("Short 20 kg"),
 * never colour alone. Built on Badge, the library's one pill.
 */
function StatusPill({ tone = "neutral", dot = true, ...props }: StatusPillProps) {
  return <Badge data-slot="status-pill" variant={VARIANT[tone]} dot={dot} {...props} />;
}

export interface CountProps extends React.HTMLAttributes<HTMLSpanElement> {
  /** The number shown. Large numbers are shown as max+ ("999+"). */
  value: number;
  max?: number;
  /** Read instead of the bare number, e.g. "12 unread". Defaults to the number. */
  label?: string;
}

/** A count chip beside a heading or a folder (the mock's .count: text on the selection tint, tabular). */
function Count({ value, max = 999, label, className, ...props }: CountProps) {
  const shown = value > max ? `${max}+` : String(value);
  return (
    <span data-slot="count" className={cn("xs-count", className)} {...props}>
      {label ? (
        <>
          <span aria-hidden="true">{shown}</span>
          <span className="xs-sr">{label}</span>
        </>
      ) : (
        shown
      )}
    </span>
  );
}

export interface TagProps extends Omit<React.HTMLAttributes<HTMLSpanElement>, "color"> {
  icon?: React.ReactNode;
  /**
   * A colour the user picked (it is the user's data, never the screen's). Default: the outline tag.
   * - `swatch`: a colour value (a classification label's `#rrggbb`) in `swatch`, with `swatchText`
   *   readable on it;
   * - `label`: the user's tag palette classes (stores/settings-store.ts KEYWORD_PALETTE) in
   *   `paletteClassName`; the library's own colours step back to them.
   */
  tone?: "swatch" | "label";
  swatch?: string;
  swatchText?: string;
  paletteClassName?: string;
  /** `dot`: a 16px round tag holding one letter; give it the name as title and screen-reader text. */
  shape?: "pill" | "dot";
  /** Cut a long name with an ellipsis inside the tag's max width. */
  truncate?: boolean;
  /** A remove button (24px to hit) after the name, named `removeLabel`. */
  onRemove?: () => void;
  removeLabel?: string;
  /** Ref of the text part (to measure and shorten a long name). */
  textRef?: React.Ref<HTMLSpanElement>;
}

/**
 * A category label in an outline (the mock's .tag: "Supplier"). Not interactive (a remove button aside);
 * for a filter use Chip. In a user's colour (a mail tag, a classification label) with `tone`; the shape,
 * type and spacing stay the library's, only the colour is data. Never colour alone: the name is there.
 */
function Tag({ icon, tone, swatch, swatchText, paletteClassName, shape, truncate, onRemove, removeLabel, textRef, className, style, children, ...props }: TagProps) {
  const vars = tone === "swatch"
    ? ({ "--xs-swatch": swatch, "--xs-swatch-fg": swatchText, ...style } as React.CSSProperties)
    : style;
  const wrapped = truncate || !!onRemove || textRef !== undefined;
  return (
    <span
      data-slot="tag"
      data-tone={tone}
      data-shape={shape === "dot" ? "dot" : undefined}
      data-truncate={truncate ? "" : undefined}
      className={cn("xs-tag", tone === "label" && paletteClassName, className)}
      style={vars}
      {...props}
    >
      {icon}
      {wrapped ? <span ref={textRef} className="xs-tag-text">{children}</span> : children}
      {onRemove && (
        <button type="button" className="xs-tag-remove" onClick={onRemove} aria-label={removeLabel} title={removeLabel}>
          <X className="xs-ic" aria-hidden />
        </button>
      )}
    </span>
  );
}

export { StatusPill, Count, Tag };
