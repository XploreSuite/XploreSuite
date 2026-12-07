// SPDX-License-Identifier: AGPL-3.0-only
//
// The contacts app's list parts (styles/contacts.css), general enough for any list app:
//
//   <ListLetter>A</ListLetter>                                   the letter over an A-Z group (sticky: the screen's layout)
//   <FilterPanel label="Filters">...</FilterPanel>                a list's filters under its toolbar
//   <TriStateChip value={true|false|null} icon={<Mail />} onClick={cycle}>Has email</TriStateChip>
//   <CornerCount value={3} />                                     a count on a button's corner
//
// The app ground (.xs-app-ground [data-canvas]), Mountain View's content card (.xs-app-card) and the
// hover fill of a row whose menu is open (.xs-row[data-menu-open]) are classes only. No hooks: the page
// skeletons draw ListLetter on the server.

import * as React from "react";
import { cn } from "@/lib/cn";

/** The letter over a group of an A-Z list. Decorative by default: the group carries the name. */
const ListLetter = React.forwardRef<HTMLDivElement, React.HTMLAttributes<HTMLDivElement>>(function ListLetter(
  { className, ...props },
  ref,
) {
  return <div ref={ref} aria-hidden="true" data-slot="list-letter" className={cn("xs-list-letter", className)} {...props} />;
});

export interface FilterPanelProps extends React.HTMLAttributes<HTMLDivElement> {
  /** The panel's accessible name ("Filters"); it is then a group. */
  label?: string;
}

/** A list's filters under its toolbar, on the sunken ground, sliding in as it opens. */
const FilterPanel = React.forwardRef<HTMLDivElement, FilterPanelProps>(function FilterPanel({ label, className, ...props }, ref) {
  return (
    <div
      ref={ref}
      role={label ? "group" : undefined}
      aria-label={label}
      data-slot="filter-panel"
      className={cn("xs-filter-panel", className)}
      {...props}
    />
  );
});

export interface TriStateChipProps extends Omit<React.ButtonHTMLAttributes<HTMLButtonElement>, "value"> {
  /** true: must have (selection tint); false: must not have (struck through); null: either. */
  value: boolean | null;
  /** A leading icon (decorative). */
  icon?: React.ReactNode;
}

/** A filter chip with three states; the screen cycles the value on click. */
const TriStateChip = React.forwardRef<HTMLButtonElement, TriStateChipProps>(function TriStateChip(
  { value, icon, type = "button", className, children, ...props },
  ref,
) {
  return (
    <button
      ref={ref}
      type={type}
      data-slot="tri-state-chip"
      data-tri={value === true ? "on" : value === false ? "off" : undefined}
      className={cn("xs-chip", className)}
      {...props}
    >
      {icon}
      <span>{children}</span>
    </button>
  );
});

export interface CornerCountProps extends React.HTMLAttributes<HTMLSpanElement> {
  value: number;
}

/** A small count on the top end corner of a button (how many filters are on); the button carries the name. */
function CornerCount({ value, className, ...props }: CornerCountProps) {
  return (
    <span aria-hidden="true" data-slot="corner-count" className={cn("xs-corner-count", className)} {...props}>
      {value}
    </span>
  );
}

export { ListLetter, FilterPanel, TriStateChip, CornerCount };
