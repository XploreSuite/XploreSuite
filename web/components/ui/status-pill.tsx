// SPDX-License-Identifier: AGPL-3.0-only
import * as React from "react";
import { cn } from "@/lib/cn";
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

export interface TagProps extends React.HTMLAttributes<HTMLSpanElement> {
  icon?: React.ReactNode;
}

/** A category label in an outline (the mock's .tag: "Supplier"). Not interactive; for a filter use Chip. */
function Tag({ icon, className, children, ...props }: TagProps) {
  return (
    <span data-slot="tag" className={cn("xs-tag", className)} {...props}>
      {icon}
      {children}
    </span>
  );
}

export { StatusPill, Count, Tag };
