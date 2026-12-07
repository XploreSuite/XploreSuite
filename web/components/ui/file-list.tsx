// SPDX-License-Identifier: AGPL-3.0-only
"use client";

// The parts of a file list (styles/file-list.css), drawn so any app that lists files or other items
// as rows and tiles can use them:
//   <FileItem kind="row|folder|tile" aria-selected [dropTarget] [focused] [cut]>   a row or tile
//   <FileItemThumb>                     a tile's preview area (the picture or the big icon)
//   <ItemCheck checked onToggle label>  an item's select box (a native role="checkbox" button)
//   <ColumnSortButton label active direction onClick>   a column title that sorts
//   <TileButton>                        a bordered card that is one button (an account, a shared folder)
//   <DropOverlay icon>                  "drop here" over a list while files are dragged over it
//   <Marquee style={rect}>              the rubber band of a drag-select
// Screens own the layout (grid columns, size, padding, position); colours, edges, corners, focus rings
// and motion come from here. Selection is the item's aria-selected="true".

import * as React from "react";
import { ArrowDown, ArrowUp } from "@/components/icons";
import { CheckMark } from "@/components/ui/checkbox";
import { cn } from "@/lib/cn";

export type FileItemKind = "row" | "folder" | "tile";

export interface FileItemProps extends React.HTMLAttributes<HTMLDivElement> {
  /** row: a line of a list (a hairline under it); folder: a one-line tile; tile: a card with a preview. */
  kind: FileItemKind;
  /** Something dragged over it would land in it (a folder): the primary tint and edge. */
  dropTarget?: boolean;
  /** The keyboard's place in the list: a ring in the focus colour. */
  focused?: boolean;
  /** Cut to the clipboard: drawn faded until pasted. */
  cut?: boolean;
}

/** A row or tile of a file list: hover, selection (aria-selected), drop target, keyboard place, cut. */
export const FileItem = React.forwardRef<HTMLDivElement, FileItemProps>(function FileItem(
  { kind, dropTarget, focused, cut, className, ...props },
  ref,
) {
  return (
    <div
      ref={ref}
      data-slot="file-item"
      data-kind={kind}
      data-drop={dropTarget ? "" : undefined}
      data-focused={focused ? "" : undefined}
      data-cut={cut ? "" : undefined}
      className={cn("xs-fileitem", className)}
      {...props}
    />
  );
});

/** A tile's preview area, on the sunken ground with a hairline under it. */
export const FileItemThumb = React.forwardRef<HTMLDivElement, React.HTMLAttributes<HTMLDivElement>>(function FileItemThumb(
  { className, ...props },
  ref,
) {
  return <div ref={ref} data-slot="file-item-thumb" className={cn("xs-fileitem-thumb", className)} {...props} />;
});

export interface ItemCheckProps extends Omit<React.ButtonHTMLAttributes<HTMLButtonElement>, "onClick" | "children"> {
  checked: boolean;
  /** Called by a click, Enter or Space. The click does not reach the item (it would select it). */
  onToggle: () => void;
  /** The accessible name ("Select report.pdf"). */
  label: string;
}

/**
 * An item's select box: a native button with role="checkbox" (Enter and Space press it, as any
 * button), drawn as the library checkbox (CheckMark), with a 44px hit area on a touch screen or with
 * large targets on. A double-click on it does not open the item.
 */
export const ItemCheck = React.forwardRef<HTMLButtonElement, ItemCheckProps>(function ItemCheck(
  { checked, onToggle, label, className, onDoubleClick, type = "button", ...props },
  ref,
) {
  return (
    <button
      ref={ref}
      type={type}
      role="checkbox"
      aria-checked={checked}
      aria-label={label}
      data-slot="item-check"
      className={cn("xs-item-check", className)}
      onClick={(e) => {
        e.stopPropagation();
        onToggle();
      }}
      onDoubleClick={(e) => {
        e.stopPropagation();
        onDoubleClick?.(e);
      }}
      {...props}
    >
      <CheckMark checked={checked} />
    </button>
  );
});

export interface ColumnSortButtonProps extends Omit<React.ButtonHTMLAttributes<HTMLButtonElement>, "children"> {
  label: React.ReactNode;
  /** The list is sorted by this column: the text colour and the direction arrow. */
  active?: boolean;
  direction?: "asc" | "desc";
}

/** A column title that sorts the list (put it in the column header that carries aria-sort). */
export const ColumnSortButton = React.forwardRef<HTMLButtonElement, ColumnSortButtonProps>(function ColumnSortButton(
  { label, active = false, direction = "asc", type = "button", className, ...props },
  ref,
) {
  return (
    <button
      ref={ref}
      type={type}
      data-slot="column-sort"
      data-active={active ? "" : undefined}
      className={cn("xs-sort-btn", className)}
      {...props}
    >
      {label}
      {active && (direction === "asc" ? <ArrowUp aria-hidden="true" /> : <ArrowDown aria-hidden="true" />)}
    </button>
  );
});

/** A bordered card that is one button (an account to open, a folder shared with you); hover tint, focus ring. */
export const TileButton = React.forwardRef<HTMLButtonElement, React.ButtonHTMLAttributes<HTMLButtonElement>>(function TileButton(
  { type = "button", className, ...props },
  ref,
) {
  return <button ref={ref} type={type} data-slot="tile-button" className={cn("xs-tile-btn", className)} {...props} />;
});

export interface DropOverlayProps extends React.HTMLAttributes<HTMLDivElement> {
  /** Drawn above the message, in the link colour. */
  icon?: React.ReactNode;
}

/** "Drop here" over a list while files are dragged over it: a dashed primary edge, the message on a card. */
export function DropOverlay({ icon, children, className, ...props }: DropOverlayProps) {
  return (
    <div data-slot="drop-overlay" className={cn("xs-drop-overlay", className)} {...props}>
      <div className="xs-drop-overlay-card">
        {icon}
        <p>{children}</p>
      </div>
    </div>
  );
}

/** The rubber band of a drag-select; the screen places and sizes it (style). Decorative. */
export function Marquee({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) {
  return <div aria-hidden="true" data-slot="marquee" className={cn("xs-marquee", className)} {...props} />;
}
