// SPDX-License-Identifier: AGPL-3.0-only
"use client";

import * as React from "react";
import { DayPicker, getDefaultClassNames, type DayButton } from "@daypicker/react";
import { ChevronDown, ChevronLeft, ChevronRight } from "@/components/icons";
import { buttonClasses } from "@/components/ui/button";
import { cn } from "@/lib/cn";
import { FOCUS_RING } from "@/components/ui/control-styles";

// A month grid (DayPicker: role grid, arrow keys move by day/week, PageUp/PageDown by month,
// Home/End by week, the focused day is announced; dir="rtl" mirrors it). Pass `locale` and
// `weekStartsOn` from the user's settings where the caller knows them.

export type CalendarProps = React.ComponentProps<typeof DayPicker>;

function Calendar({ className, classNames, showOutsideDays = true, captionLayout = "label", components, ...props }: CalendarProps) {
  const d = getDefaultClassNames();
  return (
    <DayPicker
      showOutsideDays={showOutsideDays}
      captionLayout={captionLayout}
      className={cn("group/calendar w-fit bg-(--xs-c-surface) p-3 text-(--xs-c-text) [--cell-size:--spacing(9)]", className)}
      classNames={{
        root: cn("w-fit", d.root),
        months: cn("relative flex flex-col gap-4 md:flex-row", d.months),
        month: cn("flex w-full flex-col gap-4", d.month),
        nav: cn("absolute inset-x-0 top-0 flex w-full items-center justify-between gap-1", d.nav),
        button_previous: cn(buttonClasses("ghost", "icon-sm"), "size-(--cell-size) p-0 aria-disabled:opacity-50", d.button_previous),
        button_next: cn(buttonClasses("ghost", "icon-sm"), "size-(--cell-size) p-0 aria-disabled:opacity-50", d.button_next),
        month_caption: cn("flex h-(--cell-size) w-full items-center justify-center px-(--cell-size)", d.month_caption),
        dropdowns: cn("flex h-(--cell-size) w-full items-center justify-center gap-1.5 text-sm font-medium", d.dropdowns),
        dropdown_root: cn("relative rounded-(--xs-r-input) border border-(--xs-c-ctrl) has-focus:border-(--xs-c-focus)", d.dropdown_root),
        dropdown: cn("absolute inset-0 bg-(--xs-c-surface) opacity-0", d.dropdown),
        caption_label: cn(
          "select-none font-medium",
          captionLayout === "label" ? "text-sm" : "flex h-8 items-center gap-1 rounded-(--xs-r-input) ps-2 pe-1 text-sm [&>svg]:size-3.5 [&>svg]:text-(--xs-c-muted)",
          d.caption_label
        ),
        month_grid: cn("w-full border-collapse", d.month_grid),
        weekdays: cn("flex", d.weekdays),
        weekday: cn("flex-1 select-none text-xs font-normal text-(--xs-c-muted)", d.weekday),
        week: cn("mt-1 flex w-full", d.week),
        week_number_header: cn("w-(--cell-size) select-none", d.week_number_header),
        week_number: cn("select-none text-xs text-(--xs-c-muted)", d.week_number),
        day: cn("group/day relative aspect-square size-(--cell-size) p-0 text-center select-none", d.day),
        range_start: cn("rounded-s-(--xs-r-btn) bg-(--xs-c-sel)", d.range_start),
        range_middle: cn("rounded-none", d.range_middle),
        range_end: cn("rounded-e-(--xs-r-btn) bg-(--xs-c-sel)", d.range_end),
        today: cn("[&>button]:font-semibold [&>button]:text-(--xs-c-link)", d.today),
        outside: cn("text-(--xs-c-muted) aria-selected:text-(--xs-c-muted)", d.outside),
        disabled: cn("text-(--xs-c-muted) opacity-50", d.disabled),
        hidden: cn("invisible", d.hidden),
        ...classNames,
      }}
      components={{
        Root: ({ className: rootClass, rootRef, ...rootProps }) => (
          <div data-slot="calendar" ref={rootRef} className={rootClass} {...rootProps} />
        ),
        Chevron: ({ className: iconClass, orientation }) => {
          const Icon = orientation === "left" ? ChevronLeft : orientation === "right" ? ChevronRight : ChevronDown;
          return <Icon className={cn("size-4", orientation !== "down" && orientation !== "up" && "rtl:rotate-180", iconClass)} aria-hidden="true" />;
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
      data-selected-single={single || undefined}
      data-range-start={modifiers.range_start || undefined}
      data-range-end={modifiers.range_end || undefined}
      data-range-middle={modifiers.range_middle || undefined}
      className={cn(
        "flex size-full items-center justify-center rounded-(--xs-r-btn) text-sm tabular-nums hover:bg-(--xs-c-hover)",
        "transition-colors duration-(--xs-dur-fast) ease-(--xs-ease-standard)",
        FOCUS_RING,
        "data-[selected-single]:bg-(--xs-c-primary) data-[selected-single]:text-(--xs-c-on-primary)",
        "data-[range-start]:bg-(--xs-c-primary) data-[range-start]:text-(--xs-c-on-primary)",
        "data-[range-end]:bg-(--xs-c-primary) data-[range-end]:text-(--xs-c-on-primary)",
        "data-[range-middle]:rounded-none data-[range-middle]:bg-transparent",
        className
      )}
      {...props}
    />
  );
}

export { Calendar, CalendarDayButton };
