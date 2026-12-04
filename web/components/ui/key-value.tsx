// SPDX-License-Identifier: AGPL-3.0-only
import * as React from "react";
import { cn } from "@/lib/cn";

export interface KeyValueItem {
  label: React.ReactNode;
  value: React.ReactNode;
  /** Tabular figures for amounts, counts and times. */
  numeric?: boolean;
  /** Stable key when labels are not strings. */
  id?: string;
}

export interface KeyValueListProps extends React.HTMLAttributes<HTMLDListElement> {
  items: KeyValueItem[];
  /** grid: label column and value column (details panes); stacked: label above value (narrow panes). */
  layout?: "grid" | "stacked";
  /** A hairline between pairs. */
  dividers?: boolean;
}

/** Label / value pairs as a description list (dl/dt/dd): label muted, value in the text colour. */
function KeyValueList({ items, layout = "grid", dividers, className, ...props }: KeyValueListProps) {
  return (
    <dl data-slot="key-value" data-layout={layout} data-dividers={dividers ? "" : undefined} className={cn("xs-kv", className)} {...props}>
      {items.map((it, i) => (
        <div key={it.id ?? (typeof it.label === "string" ? it.label : i)}>
          <dt>{it.label}</dt>
          <dd data-numeric={it.numeric ? "" : undefined}>{it.value}</dd>
        </div>
      ))}
    </dl>
  );
}

export { KeyValueList };
