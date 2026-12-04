// SPDX-License-Identifier: AGPL-3.0-only
//
// Proofreading parts (styles/proofreading.css): the kind dot, an issue row of the issues panel and
// the issue card of the plain-text composer. The underline marks in the text are decorations an
// editor draws with issueMarkAttrs(). A kind is never colour alone: write it beside the dot.
import * as React from "react";
import { cn } from "@/lib/cn";

export type IssueKind = "spelling" | "grammar" | "style" | "other";

/** The attributes of an underline mark (a ProseMirror decoration, a span). */
export function issueMarkAttrs(kind: IssueKind, active: boolean): { class: string; "data-kind": IssueKind; "data-active"?: string } {
  return { class: "xs-issue-mark", "data-kind": kind, ...(active ? { "data-active": "" } : {}) };
}

/** The kind's dot (decorative: its kind is written next to it). */
export function IssueKindDot({ kind, className }: { kind: IssueKind; className?: string }) {
  return <span className={cn("xs-issue-dot", className)} data-kind={kind} aria-hidden="true" />;
}

/** One issue in the issues panel: a full-width row button. */
export const IssueRow = React.forwardRef<HTMLButtonElement, React.ButtonHTMLAttributes<HTMLButtonElement>>(function IssueRow(
  { className, type = "button", ...props },
  ref,
) {
  return <button ref={ref} type={type} className={cn("xs-issue-row", className)} {...props} />;
});

/** One issue of the plain-text composer, with its actions in place. */
export const IssueCard = React.forwardRef<HTMLDivElement, React.HTMLAttributes<HTMLDivElement>>(function IssueCard(
  { className, ...props },
  ref,
) {
  return <div ref={ref} className={cn("xs-issue-card", className)} {...props} />;
});
