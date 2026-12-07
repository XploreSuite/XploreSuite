// SPDX-License-Identifier: AGPL-3.0-only
"use client";

import * as React from "react";
import { cn } from "@/lib/cn";

/**
 * A rule read as a sentence (styles/pickers.css .xs-rule): a filter rule's "If … Then …" lines, each a
 * keyword in its tone and the parts as small chips on the sunken ground. Plain text, no controls:
 * the row that holds it opens the rule.
 *
 * ```tsx
 * <RuleLines>
 *   <RuleLine keyword="If" tone="info">
 *     <RuleChip><RulePart tone="info">From</RulePart><RulePart muted>contains</RulePart>“Acme”</RuleChip>
 *     <RuleJoin>and</RuleJoin> …
 *   </RuleLine>
 *   <RuleLine keyword="Then" tone="ok">…</RuleLine>
 * </RuleLines>
 * ```
 */
export type RuleTone = "info" | "ok" | "primary";

function RuleLines({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) {
  return <div data-slot="rule-lines" className={cn("xs-rule", className)} {...props} />;
}

export interface RuleLineProps extends React.HTMLAttributes<HTMLDivElement> {
  /** The line's keyword: "If", "Then", "Active". */
  keyword: React.ReactNode;
  tone: RuleTone;
}

function RuleLine({ keyword, tone, className, children, ...props }: RuleLineProps) {
  return (
    <div className={cn("xs-rule-line", className)} {...props}>
      <span className="xs-rule-key" data-tone={tone}>{keyword}</span>
      {children}
    </div>
  );
}

/** One part of the rule (a condition, an action, a period) on the sunken ground. */
const RuleChip = React.forwardRef<HTMLSpanElement, React.HTMLAttributes<HTMLSpanElement>>(function RuleChip(
  { className, ...props },
  ref,
) {
  return <span ref={ref} className={cn("xs-rule-chip", className)} {...props} />;
});

export interface RulePartProps extends React.HTMLAttributes<HTMLSpanElement> {
  /** The chip's head (the field, the action) in the line's tone. */
  tone?: RuleTone;
  /** A word between (a comparator, a value's "or"): muted. */
  muted?: boolean;
}

function RulePart({ tone, muted, className, ...props }: RulePartProps) {
  return <span data-tone={tone} data-muted={muted ? "" : undefined} className={cn("xs-rule-part", className)} {...props} />;
}

/** The word that joins parts ("and", "or", "match all"): small, muted, italic. */
function RuleJoin({ className, ...props }: React.HTMLAttributes<HTMLSpanElement>) {
  return <span className={cn("xs-rule-join", className)} {...props} />;
}

export { RuleLines, RuleLine, RuleChip, RulePart, RuleJoin };
