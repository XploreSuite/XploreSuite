// SPDX-License-Identifier: AGPL-3.0-only
"use client";

import * as React from "react";
import { DateLib, DayPicker, type DateLibOptions, type DayButton, type Modifiers } from "@daypicker/react";
import { ChevronDown, ChevronLeft, ChevronRight, ChevronUp } from "@/components/icons";
import { cn } from "@/lib/cn";

// A month grid (DayPicker: role grid, arrow keys move by day/week, PageUp/PageDown by month,
// Home/End by week, the focused day is announced; dir="rtl" mirrors it). Pass `locale` and
// `weekStartsOn` from the user's settings where the caller knows them. Drawn entirely by
// styles/inputs.css (.xs-cal*): DayPicker's own stylesheet is not used.

export type CalendarProps = React.ComponentProps<typeof DayPicker> & {
  /** sm: 30px day cells (a side panel); md: 36px (default). */
  size?: "sm" | "md";
};

const CLASS_NAMES = {
  root: "xs-cal",
  months: "xs-cal-months",
  month: "xs-cal-month",
  nav: "xs-cal-nav",
  button_previous: "xs-cal-nav-btn",
  button_next: "xs-cal-nav-btn",
  month_caption: "xs-cal-caption",
  caption_label: "xs-cal-caption-label",
  dropdowns: "xs-cal-dropdowns",
  dropdown_root: "xs-cal-dropdown-root",
  dropdown: "xs-cal-dropdown",
  months_dropdown: "xs-cal-months-dropdown",
  years_dropdown: "xs-cal-years-dropdown",
  month_grid: "xs-cal-grid",
  weekdays: "xs-cal-weekdays",
  weekday: "xs-cal-weekday",
  weeks: "xs-cal-weeks",
  week: "xs-cal-week",
  week_number: "xs-cal-week-number",
  week_number_header: "xs-cal-week-number-header",
  day: "xs-cal-day",
  day_button: "xs-cal-day-btn",
  footer: "xs-cal-footer",
  chevron: "xs-ic",
  // Modifiers (on the day cell); the day button carries data-* for the look.
  today: "xs-cal-today",
  selected: "xs-cal-selected",
  outside: "xs-cal-outside",
  disabled: "xs-cal-disabled",
  hidden: "xs-cal-hidden",
  focused: "xs-cal-focused",
  range_start: "xs-cal-range-start",
  range_middle: "xs-cal-range-middle",
  range_end: "xs-cal-range-end",
} as const;

/**
 * A day's accessible name. It must contain the number the button shows as a whole word (WCAG 2.5.3,
 * label in name): DayPicker's default, the locale's long date ("PPPP"), writes an ordinal in English
 * ("November 30th"), which a speech user saying "30" would not match. The locale's long date is kept
 * where it already holds the day as written ("Montag, 30. November 2026"); otherwise weekday, day,
 * month, year ("Monday, 30 November 2026"). "Today" and "selected" as DayPicker says them.
 */
function labelDayButton(date: Date, modifiers: Modifiers, options?: DateLibOptions, dateLib?: DateLib): string {
  const lib = dateLib ?? new DateLib(options);
  const day = lib.format(date, "d");
  const long = lib.format(date, "PPPP");
  const wholeWord = new RegExp(`(^|[^\\p{L}\\p{N}])${day}($|[^\\p{L}\\p{N}])`, "u");
  let label = wholeWord.test(long) ? long : lib.format(date, "EEEE, d MMMM yyyy");
  if (modifiers.today) label = `Today, ${label}`;
  if (modifiers.selected) label = `${label}, selected`;
  return label;
}

function Calendar({ className, classNames, showOutsideDays = true, captionLayout = "label", components, labels, size, ...props }: CalendarProps) {
  return (
    <DayPicker
      showOutsideDays={showOutsideDays}
      captionLayout={captionLayout}
      className={className}
      classNames={{ ...CLASS_NAMES, ...classNames }}
      labels={{ labelDayButton, ...labels }}
      components={{
        Root: ({ className: rootClass, rootRef, ...rootProps }) => (
          <div data-slot="calendar" data-size={size} ref={rootRef} className={rootClass} {...rootProps} />
        ),
        Chevron: ({ className: iconClass, orientation }) => {
          const Icon = orientation === "left" ? ChevronLeft : orientation === "right" ? ChevronRight : orientation === "up" ? ChevronUp : ChevronDown;
          // Previous / next point the other way in a right-to-left language.
          const flip = orientation === "left" || orientation === "right" ? { "data-flip-rtl": "" } : {};
          return <Icon className={cn("xs-ic", iconClass)} aria-hidden="true" {...flip} />;
        },
        DayButton: CalendarDayButton,
        ...components,
      }}
      {...props}
    />
  );
}

function CalendarDayButton({ className, day, modifiers, ...props }: React.ComponentProps<typeof DayButton>) {
  const ref = React.useRef<HTMLButtonElement>(null);
  React.useEffect(() => {
    if (modifiers.focused) ref.current?.focus();
  }, [modifiers.focused]);
  const single = modifiers.selected && !modifiers.range_start && !modifiers.range_end && !modifiers.range_middle;
  return (
    <button
      ref={ref}
      type="button"
      data-day={day.isoDate}
      data-today={modifiers.today || undefined}
      data-outside={modifiers.outside || undefined}
      data-disabled={modifiers.disabled || undefined}
      data-selected-single={single || undefined}
      data-range-start={modifiers.range_start || undefined}
      data-range-end={modifiers.range_end || undefined}
      data-range-middle={modifiers.range_middle || undefined}
      // A caller's own "marked" modifier (DayPicker modifiers={{ marked: dates }}): the day has
      // something on it, a small dot under the number (styles/inputs.css), not on today or a chosen day.
      data-marked={modifiers.marked || undefined}
      className={cn("xs-cal-day-btn", className)}
      {...props}
    />
  );
}

export { Calendar, CalendarDayButton };
