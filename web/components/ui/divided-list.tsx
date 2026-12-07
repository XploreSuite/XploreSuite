// SPDX-License-Identifier: AGPL-3.0-only
import * as React from "react";
import { cn } from "@/lib/cn";

export interface DividedListProps extends React.HTMLAttributes<HTMLElement> {
  /** The element to render. Default ul (children are li); div for rows that are not list items. */
  as?: "ul" | "ol" | "div";
  /** Only the hairlines between rows, no frame around them (the sections of a long form). */
  bare?: boolean;
}

/**
 * A plain bordered list of rows with hairlines between them (a summary, a list of files):
 * styles/base.css .xs-divided. For selectable rows use ListRow; for label and value pairs KeyValueList.
 */
const DividedList = React.forwardRef<HTMLElement, DividedListProps>(function DividedList(
  { as = "ul", bare, className, ...props },
  ref,
) {
  const C = as as "ul";
  return <C ref={ref as React.Ref<HTMLUListElement>} data-slot="divided-list" data-bare={bare ? "" : undefined} className={cn("xs-divided", className)} {...props} />;
});

export { DividedList };
