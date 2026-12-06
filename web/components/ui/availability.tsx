// SPDX-License-Identifier: AGPL-3.0-only
//
// Availability: who is free when, for the event editor (styles/availability.css .xs-avail-*).
//   <AvailabilityDot status="busy" soft />               an attendee's state beside their name
//   <AvailabilityGrid> <AvailabilityNames>…</AvailabilityNames> <timeline>…</timeline> </AvailabilityGrid>
//   <AvailabilityRow dim>  <AvailabilityBlock kind="busy" style={{ insetInlineStart, width }} />  </AvailabilityRow>
//   <AvailabilityTick style={{ insetInlineStart }} />    an hour line;  <AvailabilityHour>9 AM</AvailabilityHour>
//   <AvailabilitySlot …/>                                the chosen time: a focusable, draggable block
//   <AvailabilityKey kind="tentative">Tentative</AvailabilityKey>   one entry of the legend
// The screen places blocks on its timeline (inset-inline-start and width); the look (busy, tentative
// stripes, everyone free, outside working hours, not checked hatch, loading) is the library's.
import * as React from "react";
import { cn } from "@/lib/cn";

export type AvailabilityStatus = "free" | "busy" | "tentative" | "unknown";

export interface AvailabilityDotProps extends React.HTMLAttributes<HTMLSpanElement> {
  status: AvailabilityStatus;
  /** An optional attendee: their busy time doesn't block the slot, so it is drawn faint. */
  soft?: boolean;
}

/** A small round mark of an attendee's state. Decorative: the row says the state in words. */
export function AvailabilityDot({ status, soft, className, ...props }: AvailabilityDotProps) {
  return (
    <span
      aria-hidden="true"
      data-slot="availability-dot"
      data-status={status}
      data-soft={soft ? "" : undefined}
      className={cn("xs-avail-dot", className)}
      {...props}
    />
  );
}

/** busy, tentative (striped), free (everyone free), outside (working hours), unchecked (hatched), loading. */
export type AvailabilityKind = "busy" | "tentative" | "free" | "outside" | "unchecked" | "loading";

export interface AvailabilityBlockProps extends React.HTMLAttributes<HTMLDivElement> {
  kind: AvailabilityKind;
}

/** A stretch of time on a timeline row; the screen sets where (inset-inline-start, width). */
export function AvailabilityBlock({ kind, className, ...props }: AvailabilityBlockProps) {
  return <div data-slot="availability-block" data-kind={kind} className={cn("xs-avail-block", className)} {...props} />;
}

/** The frame of the people-by-hours grid: bordered, scrolls sideways. */
export const AvailabilityGrid = React.forwardRef<HTMLDivElement, React.HTMLAttributes<HTMLDivElement>>(function AvailabilityGrid(
  { className, ...props },
  ref,
) {
  return <div ref={ref} data-slot="availability-grid" className={cn("xs-avail-grid", className)} {...props} />;
});

/** The names column: stays in view while the hours scroll. */
export function AvailabilityNames({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) {
  return <div data-slot="availability-names" className={cn("xs-avail-names", className)} {...props} />;
}

export interface AvailabilityRowProps extends React.HTMLAttributes<HTMLDivElement> {
  /** An optional attendee's row: faint. */
  dim?: boolean;
  /** The last row (everyone): no rule under it. */
  last?: boolean;
  /** The hour labels' row. */
  head?: boolean;
}

/** One row of the grid (a person, everyone, or the hours), with the rule under it. */
export function AvailabilityRow({ dim, last, head, className, ...props }: AvailabilityRowProps) {
  return (
    <div
      data-slot="availability-row"
      data-dim={dim ? "" : undefined}
      data-last={last ? "" : undefined}
      data-head={head ? "" : undefined}
      className={cn("xs-avail-row", className)}
      {...props}
    />
  );
}

/** A faint line at an hour, across every row. */
export function AvailabilityTick({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) {
  return <div aria-hidden="true" data-slot="availability-tick" className={cn("xs-avail-tick", className)} {...props} />;
}

/** An hour's label in the head row. */
export function AvailabilityHour({ className, ...props }: React.HTMLAttributes<HTMLSpanElement>) {
  return <span data-slot="availability-hour" className={cn("xs-avail-hour", className)} {...props} />;
}

/** The chosen time on the timeline: focusable, dragged and resized by the screen. */
export const AvailabilitySlot = React.forwardRef<HTMLDivElement, React.HTMLAttributes<HTMLDivElement>>(function AvailabilitySlot(
  { className, ...props },
  ref,
) {
  return <div ref={ref} data-slot="availability-slot" className={cn("xs-avail-slot", className)} {...props} />;
});

/** The slot's end handle (a drag widens or narrows it). */
export function AvailabilitySlotHandle({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) {
  return <div aria-hidden="true" data-slot="availability-slot-handle" className={cn("xs-avail-slot-handle", className)} {...props} />;
}

/** One entry of the legend: the block's look in small, then its name. */
export function AvailabilityKey({ kind, children, className, ...props }: { kind: AvailabilityKind } & React.HTMLAttributes<HTMLSpanElement>) {
  return (
    <span data-slot="availability-key" className={cn("xs-avail-key", className)} {...props}>
      <span aria-hidden="true" data-kind={kind} className="xs-avail-block" data-swatch="" />
      {children}
    </span>
  );
}
