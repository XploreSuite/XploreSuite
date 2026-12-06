// SPDX-License-Identifier: AGPL-3.0-only
//
// The calendar's grids (styles/calendar-grid.css): an event's tile and its reply marker and dot, a task
// on its due day, a date, the small buttons of the grids, an agenda row and a phone's full-screen editor.
// A calendar's colour is the user's data: it reaches the library as --xs-ev (and the text colour readable
// on it as --xs-ev-on), never as the screen's own background or colour. Screens own the layout.
//
//   <EventTile shape="block" fill="solid" color="#0b8043" onColor="#fff" selected separated>…</EventTile>
//   <EventReplyMarker color={c} onColor={on} onClick={…}>?</EventReplyMarker>
//   <EventDot color={c} kind="ring" size="xs" />
//   <GridTaskChip color={c} size="compact"><GridTaskCheck done={…} label="Mark complete" /><GridTaskOpen>…</GridTaskOpen></GridTaskChip>
//   <DayNumber as="button" size="xl" today aria-label="Monday, 7 December 2026">7</DayNumber>
//   <GridButton variant="pill">…</GridButton>
//   <AgendaRow onClick={…}>…</AgendaRow>
//   <PanelDialog ref={trap} label="New task" className="fixed inset-0">…</PanelDialog>
import * as React from "react";
import { Check } from "@/components/icons";
import { cn } from "@/lib/cn";

/** The user's colour (and the text colour readable on it) as the library's custom properties. */
function evVars(color: string | undefined, onColor: string | undefined, style: React.CSSProperties | undefined): React.CSSProperties | undefined {
  if (!color && !onColor) return style;
  return {
    ...(color ? { "--xs-ev": color } : {}),
    ...(onColor ? { "--xs-ev-on": onColor } : {}),
    ...style,
  } as React.CSSProperties;
}

const flag = (on: boolean | undefined) => (on ? "" : undefined);

/**
 * solid: filled in the colour; tint: the light style (a tint with a bar along the start edge); off:
 * declined or cancelled (an outline); needs-action: an invitation not answered yet (an outline over a
 * hatch); tentative: answered "maybe" (a dashed outline over a tint); text / dot: the month's timed
 * events as coloured text, or a dot and text, with no fill.
 */
export type EventTileFill = "solid" | "tint" | "off" | "needs-action" | "tentative" | "text" | "dot";

export interface EventTileProps extends React.HTMLAttributes<HTMLElement> {
  /** The event's colour (data): --xs-ev. */
  color?: string;
  /** The text colour readable on it (lib/color-transform readableTextOn): --xs-ev-on. */
  onColor?: string;
  fill: EventTileFill;
  /** chip: a one-line all-day entry (medium weight); span: a bar across days; block: a timed block. */
  shape: "chip" | "span" | "block";
  /** The open event: a ring in the primary colour. */
  selected?: boolean;
  /** A hairline of the ground around it, against the blocks beside it. */
  separated?: boolean;
  /** It goes on before / after what is drawn: that edge is square (the start or top, the end or bottom). */
  cutStart?: boolean;
  cutEnd?: boolean;
  /** Being dragged: faded. */
  dragging?: boolean;
  /** xs: 10px text (a phone's month). */
  size?: "xs";
  /** Lifted with the popover shadow (the new event's preview over the grid). */
  raised?: boolean;
  /** A button (default) or, for a preview nobody presses, a div. */
  as?: "button" | "div";
  type?: "button" | "submit";
  draggable?: boolean;
  tabIndex?: number;
}

/** An event in a calendar grid, drawn in its calendar's colour. */
const EventTile = React.forwardRef<HTMLElement, EventTileProps>(function EventTile(
  { color, onColor, fill, shape, selected, separated, cutStart, cutEnd, dragging, size, raised, as = "button", type, className, style, ...props },
  ref,
) {
  const common = {
    "data-slot": "event-tile",
    "data-fill": fill,
    "data-shape": shape,
    "data-selected": flag(selected),
    "data-separated": flag(separated),
    "data-cut-start": flag(cutStart),
    "data-cut-end": flag(cutEnd),
    "data-dragging": flag(dragging),
    "data-size": size,
    "data-raised": flag(raised),
    className: cn("xs-ev", className),
    style: evVars(color, onColor, style),
  };
  if (as === "div") return <div ref={ref as React.Ref<HTMLDivElement>} {...common} {...props} />;
  return <button ref={ref as React.Ref<HTMLButtonElement>} type={type ?? "button"} {...common} {...props} />;
});

export interface EventReplyMarkerProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  color?: string;
  onColor?: string;
  /** sm: 10px, on a tile in a grid (default); md: 12px, beside an agenda row. */
  size?: "sm" | "md";
  /** Drawn only (nothing to press): a span, hidden from screen readers. */
  decorative?: boolean;
}

/** The "?" / "Reply" marker of an invitation the user has not answered, in the event's colour. */
const EventReplyMarker = React.forwardRef<HTMLElement, EventReplyMarkerProps>(function EventReplyMarker(
  { color, onColor, size = "sm", decorative, type = "button", className, style, ...props },
  ref,
) {
  const common = {
    "data-slot": "event-reply-marker",
    "data-size": size,
    className: cn("xs-ev-reply", className),
    style: evVars(color, onColor, style),
  };
  if (decorative) {
    const { children, ...rest } = props;
    const spanProps = rest as React.HTMLAttributes<HTMLSpanElement>;
    return <span ref={ref as React.Ref<HTMLSpanElement>} aria-hidden="true" {...common} {...spanProps}>{children}</span>;
  }
  return <button ref={ref as React.Ref<HTMLButtonElement>} type={type} {...common} {...props} />;
});

export interface EventDotProps extends Omit<React.HTMLAttributes<HTMLSpanElement>, "color"> {
  /** The calendar colour; without it, the colour of the tile around it (--xs-ev), else muted. */
  color?: string;
  /** fill: an event; ring: a task, or an event declined, cancelled or not answered; dashed: "maybe", or
   *  the new event's place; more: what has no room. */
  kind?: "fill" | "ring" | "dashed" | "more";
  /** xs 6px (a phone's month), sm 8px (a month event), md 9px (the agenda, 1.5px lines). */
  size?: "xs" | "sm" | "md";
  /** Faded: done, declined or cancelled. */
  dim?: boolean;
}

/** A calendar's colour as a dot (decorative: the text beside it says what it is). */
const EventDot = React.forwardRef<HTMLSpanElement, EventDotProps>(function EventDot(
  { color, kind = "fill", size = "sm", dim, className, style, ...props },
  ref,
) {
  return (
    <span
      ref={ref}
      aria-hidden="true"
      data-slot="event-dot"
      data-kind={kind}
      data-size={size}
      data-dim={flag(dim)}
      className={cn("xs-ev-dot", className)}
      style={evVars(color, undefined, style)}
      {...props}
    />
  );
});

export interface GridTaskChipProps extends React.HTMLAttributes<HTMLDivElement> {
  /** The task's calendar colour: --xs-ev (the tint and the bar along the start edge). */
  color?: string;
  /** compact: 10px, in a grid row; touch: 12px, a phone's 44px row. */
  size?: "compact" | "touch";
}

/** A task on its due day in the day, week and month grids: its circle and its title are two buttons. */
const GridTaskChip = React.forwardRef<HTMLDivElement, GridTaskChipProps>(function GridTaskChip(
  { color, size = "compact", className, style, ...props },
  ref,
) {
  return <div ref={ref} data-slot="grid-task-chip" data-size={size} className={cn("xs-cal-task", className)} style={evVars(color, undefined, style)} {...props} />;
});

export interface GridTaskCheckProps extends Omit<React.ButtonHTMLAttributes<HTMLButtonElement>, "children"> {
  done: boolean;
  /** What a press does ("Mark complete" / "Mark incomplete"): the button's name. */
  label: string;
}

/** The task's circle: a ring in the calendar colour, or filled in the success colour with a tick when done. */
const GridTaskCheck = React.forwardRef<HTMLButtonElement, GridTaskCheckProps>(function GridTaskCheck(
  { done, label, type = "button", className, ...props },
  ref,
) {
  return (
    <button ref={ref} type={type} aria-label={label} data-slot="grid-task-check" data-done={flag(done)} className={cn("xs-cal-task-check", className)} {...props}>
      <span className="xs-cal-task-ring">{done ? <Check aria-hidden="true" /> : null}</span>
    </button>
  );
});

/** The task's title as a button that opens it; done, struck through and muted. */
const GridTaskOpen = React.forwardRef<HTMLButtonElement, React.ButtonHTMLAttributes<HTMLButtonElement> & { done?: boolean }>(function GridTaskOpen(
  { done, type = "button", className, ...props },
  ref,
) {
  return <button ref={ref} type={type} data-slot="grid-task-open" data-done={flag(done)} className={cn("xs-cal-task-open", className)} {...props} />;
});

export interface DayNumberProps extends React.HTMLAttributes<HTMLElement> {
  /** A button (it opens the day) or a span / div (a heading's date). */
  as?: "button" | "span" | "div";
  /** xs 24px, sm 28px (12px text, the month); md 32px (16px); lg 36px, xl 40px (20px). */
  size: "xs" | "sm" | "md" | "lg" | "xl";
  /** week: the day, week and agenda heads; month: a month day (medium, bold when picked). */
  variant?: "week" | "month";
  today?: boolean;
  selected?: boolean;
  /** A day of another month (month variant): muted. */
  outside?: boolean;
  /** The month's hover tint (not on today, nor on a phone, where the whole cell is the target). */
  hover?: boolean;
  type?: "button" | "submit";
  tabIndex?: number;
}

/** A date in a round mark: filled in the primary colour on today. */
const DayNumber = React.forwardRef<HTMLElement, DayNumberProps>(function DayNumber(
  { as = "span", size, variant = "week", today, selected, outside, hover, type, className, ...props },
  ref,
) {
  const C = as as "span";
  return (
    <C
      ref={ref as React.Ref<HTMLSpanElement>}
      {...(as === "button" ? { type: type ?? "button" } : {})}
      data-slot="day-number"
      data-size={size}
      data-variant={variant}
      data-today={flag(today)}
      data-selected={flag(selected)}
      data-outside={flag(outside)}
      data-hover={flag(hover)}
      className={cn("xs-cal-daynum", className)}
      {...props}
    />
  );
});

export interface GridButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  /** toggle: the week's days switch (filled while aria-pressed); quiet: 10px muted ("+3 ▼", the all-hours
   *  switch); more: a month day's "+2 more" (12px medium); pill: events above or below the visible hours;
   *  link: the agenda's "Show earlier" (the type around it). */
  variant: "toggle" | "quiet" | "more" | "pill" | "link";
}

/** A small text or icon button inside a calendar grid; muted, the text colour and a tint on hover. */
const GridButton = React.forwardRef<HTMLButtonElement, GridButtonProps>(function GridButton(
  { variant, type = "button", className, ...props },
  ref,
) {
  return <button ref={ref} type={type} data-slot="grid-button" data-variant={variant} className={cn("xs-cal-btn", className)} {...props} />;
});

/** An event in the agenda list: the whole row is one button, tinted on hover. */
const AgendaRow = React.forwardRef<HTMLButtonElement, React.ButtonHTMLAttributes<HTMLButtonElement>>(function AgendaRow(
  { type = "button", className, ...props },
  ref,
) {
  return <button ref={ref} type={type} data-slot="agenda-row" className={cn("xs-cal-agenda-row", className)} {...props} />;
});

export interface PanelDialogProps extends React.HTMLAttributes<HTMLDivElement> {
  /** The dialog's name. */
  label: string;
}

/**
 * A modal editor that fills its pane or the screen (a phone's task editor): role dialog, aria-modal, on
 * the surface colours. The screen places it and brings its own focus trap (the ref).
 */
const PanelDialog = React.forwardRef<HTMLDivElement, PanelDialogProps>(function PanelDialog(
  { label, className, ...props },
  ref,
) {
  return <div ref={ref} role="dialog" aria-modal="true" aria-label={label} data-slot="panel-dialog" className={cn("xs-cal-panel", className)} {...props} />;
});

export { EventTile, EventReplyMarker, EventDot, GridTaskChip, GridTaskCheck, GridTaskOpen, DayNumber, GridButton, AgendaRow, PanelDialog };
