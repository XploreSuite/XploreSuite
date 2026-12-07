// SPDX-License-Identifier: AGPL-3.0-only
"use client";

import * as React from "react";
import { GripVertical } from "@/components/icons";
import { cn } from "@/lib/cn";

export interface SortableListProps extends React.HTMLAttributes<HTMLDivElement> {
  /** The list's name for a screen reader ("Filter rules"). */
  label?: string;
}

/**
 * A list whose order the user sets (styles/data.css .xs-sort-list): framed rows a few pixels apart,
 * each a SortableRow. role="list" so the rows are read as its items.
 */
const SortableList = React.forwardRef<HTMLDivElement, SortableListProps>(function SortableList(
  { label, className, ...props },
  ref,
) {
  return <div ref={ref} role="list" aria-label={label} data-slot="sortable-list" className={cn("xs-sort-list", className)} {...props} />;
});

export interface SortableRowProps extends React.HTMLAttributes<HTMLDivElement> {
  /** This row is the one being dragged: it fades. */
  dragging?: boolean;
  /** A dragged row would land here: the primary ring and the selection tint. */
  dropTarget?: boolean;
  /** Something that is off (a rule switched off): drawn faded, still usable. */
  dimmed?: boolean;
  /** The grip at the start. Default true; "pointer" shows it only where a mouse can drag (not on a phone). */
  grip?: boolean | "pointer";
  /** Lets the row be dragged (the HTML drag events are the caller's). Default true. */
  draggable?: boolean;
  /**
   * No frame: a row of a tree or a dense list (folders), with only the hover and selection tints.
   * The caller may then bring its own focusable grip (a drag library's handle) with grip={false}.
   */
  bare?: boolean;
  /** Picked for a bulk action: the selection tint. */
  selected?: boolean;
  /** role="listitem" (default), for a row of a SortableList; false for a row in a list of the caller's. */
  listItem?: boolean;
}

/**
 * One row of a SortableList (styles/data.css .xs-sort-row): a framed row with a drag grip at the start
 * and the caller's content after it; on a phone the content may wrap. The grip is decorative: the
 * order is also set with MoveButtons in the row (WCAG 2.1.1, 2.5.7), never by dragging alone.
 */
const SortableRow = React.forwardRef<HTMLDivElement, SortableRowProps>(function SortableRow(
  { dragging, dropTarget, dimmed, grip = true, draggable = true, bare, selected, listItem = true, className, children, ...props },
  ref,
) {
  return (
    <div
      ref={ref}
      role={listItem ? "listitem" : undefined}
      draggable={draggable}
      data-slot="sortable-row"
      data-dragging={dragging ? "" : undefined}
      data-drop={dropTarget ? "" : undefined}
      data-dim={dimmed ? "" : undefined}
      data-bare={bare ? "" : undefined}
      data-selected={selected ? "" : undefined}
      className={cn("xs-sort-row", className)}
      {...props}
    >
      {grip && <GripVertical className="xs-ic xs-sort-grip" data-size="sm" data-pointer-only={grip === "pointer" ? "" : undefined} aria-hidden="true" />}
      {children}
    </div>
  );
});

export { SortableList, SortableRow };
