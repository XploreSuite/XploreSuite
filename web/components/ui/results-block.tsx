// SPDX-License-Identifier: AGPL-3.0-only
import * as React from "react";
import { cn } from "@/lib/cn";

/**
 * Grouped results from elsewhere (a CRM, a chat) on the sunken ground above a list
 * (styles/pickers.css .xs-results). Layout (height, overflow, flex) stays the caller's classes.
 */
const ResultsBlock = React.forwardRef<HTMLDivElement, React.HTMLAttributes<HTMLDivElement>>(function ResultsBlock(
  { className, ...props },
  ref,
) {
  return <div ref={ref} data-slot="results-block" className={cn("xs-results", className)} {...props} />;
});

export interface ResultsTitleProps extends Omit<React.ButtonHTMLAttributes<HTMLButtonElement>, "children"> {
  /** The group's name. */
  children: React.ReactNode;
  /** How many entries it holds, after the name in parentheses. */
  count?: number;
}

/**
 * A group's heading as a button (a click gives the group the whole height: aria-pressed): small,
 * muted, the theme's header case; the text colour under the pointer or when pressed.
 */
const ResultsTitle = React.forwardRef<HTMLButtonElement, ResultsTitleProps>(function ResultsTitle(
  { children, count, type = "button", className, ...props },
  ref,
) {
  return (
    <button ref={ref} type={type} data-slot="results-title" className={cn("xs-results-title", className)} {...props}>
      <span className="xs-results-name">{children}</span>
      {count !== undefined ? <span className="xs-results-count">({count})</span> : null}
    </button>
  );
});

export interface ResultRowProps extends Omit<React.ButtonHTMLAttributes<HTMLButtonElement>, "title"> {
  /** One line per entry (less padding, no gap). */
  compact?: boolean;
  /** The entry open in the reader: the selection fill. Sets aria-current="true". */
  current?: boolean;
  /** Tooltip. */
  tooltip?: string;
}

/** One entry of a ResultsBlock: a button, the hover fill, the selection fill when it is open. */
const ResultRow = React.forwardRef<HTMLButtonElement, ResultRowProps>(function ResultRow(
  { compact, current, tooltip, type = "button", className, ...props },
  ref,
) {
  return (
    <button
      ref={ref}
      type={type}
      data-slot="result-row"
      data-compact={compact ? "" : undefined}
      aria-current={current ? "true" : undefined}
      title={tooltip}
      className={cn("xs-result", className)}
      {...props}
    />
  );
});

/** An entry's title inside a ResultRow (medium weight, the text colour). */
function ResultTitle({ className, ...props }: React.HTMLAttributes<HTMLSpanElement>) {
  return <span data-slot="result-title" className={cn("xs-result-title", className)} {...props} />;
}

/** The strip under the block: the list's own heading and the block's resize edge (hairlines, sunken ground, muted). */
function ResultsBar({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) {
  return <div data-slot="results-bar" className={cn("xs-results-bar", className)} {...props} />;
}

/** A score out of 1 as five bars, as many filled as it is worth (role="img", named by `label`). */
function ScoreBars({ score, label, className }: { score: number; label: string; className?: string }) {
  const filled = Math.round(Math.max(0, Math.min(1, score)) * 5);
  return (
    <span role="img" aria-label={label} data-slot="score-bars" className={cn("xs-bars", className)}>
      {[1, 2, 3, 4, 5].map((bar) => (
        <i key={bar} data-on={bar <= filled ? "" : undefined} />
      ))}
    </span>
  );
}

export { ResultsBlock, ResultsTitle, ResultRow, ResultTitle, ResultsBar, ScoreBars };
