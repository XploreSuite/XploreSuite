// SPDX-License-Identifier: AGPL-3.0-only
import * as React from "react";
import { cn } from "@/lib/cn";

export interface ListBarProps extends React.HTMLAttributes<HTMLDivElement> {
  /** head: the column titles of a list drawn as a table (tinted, small muted titles). */
  tone?: "plain" | "head";
}

/**
 * A strip of a list pane above or between its rows (filter chips, category tabs, a group header,
 * column titles): the row line under it, and with tone="head" the table-head look
 * (styles/toolbars.css .xs-list-bar). The screen owns its layout (flex, height, padding).
 */
const ListBar = React.forwardRef<HTMLDivElement, ListBarProps>(({ tone, className, ...props }, ref) => (
  <div ref={ref} data-slot="list-bar" data-tone={tone === "head" ? "head" : undefined} className={cn("xs-list-bar", className)} {...props} />
));
ListBar.displayName = "ListBar";

export { ListBar };
