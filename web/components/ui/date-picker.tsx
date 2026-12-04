// SPDX-License-Identifier: AGPL-3.0-only
"use client";

import * as React from "react";
import { useTranslations } from "next-intl";
import { CalendarEvent, X } from "@/components/icons";
import { IconButton } from "@/components/ui/icon-button";
import { Calendar } from "@/components/ui/calendar";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { cn } from "@/lib/cn";

export interface DatePickerProps {
  /** The chosen day, or null for none. */
  value: Date | null;
  onChange: (value: Date | null) => void;
  /** How the chosen day reads on the button (the caller formats it in the user's locale and date format). */
  format: (value: Date) => string;
  placeholder?: string;
  /** Offer a "clear" button next to the field. */
  clearable?: boolean;
  disabled?: boolean;
  /** Days that can't be picked (DayPicker matcher). */
  disabledDays?: React.ComponentProps<typeof Calendar>["disabled"];
  weekStartsOn?: 0 | 1 | 2 | 3 | 4 | 5 | 6;
  className?: string;
  size?: "sm" | "md" | "lg";
  id?: string;
  "aria-invalid"?: boolean;
  "aria-describedby"?: string;
  "aria-labelledby"?: string;
  "aria-label"?: string;
  "aria-required"?: boolean;
}

/**
 * One day, picked from a calendar in a popover: a field-looking button that says the date
 * (.xs-input .xs-select-trigger, so it lines up with every other field in each theme), the
 * calendar opens with the chosen day focused, Enter picks, Escape closes; focus returns to the
 * button. Name it with a Field (it passes id / aria-describedby / aria-invalid through).
 */
export function DatePicker({
  value,
  onChange,
  format,
  placeholder,
  clearable,
  disabled,
  disabledDays,
  weekStartsOn,
  className,
  size,
  ...aria
}: DatePickerProps) {
  const t = useTranslations("xs_ui");
  const [open, setOpen] = React.useState(false);
  return (
    <div className={cn("xs-datepicker", className)} data-slot="date-picker">
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger asChild>
          <button
            {...aria}
            type="button"
            disabled={disabled}
            aria-haspopup="dialog"
            data-size={size}
            data-placeholder={value ? undefined : ""}
            className="xs-input xs-select-trigger"
          >
            <span className="xs-select-value">
              <span>{value ? format(value) : placeholder ?? t("pick_date")}</span>
            </span>
            <CalendarEvent className="xs-ic" aria-hidden="true" />
          </button>
        </PopoverTrigger>
        <PopoverContent align="start" className="xs-cal-pop w-auto p-0">
          <Calendar
            mode="single"
            selected={value ?? undefined}
            defaultMonth={value ?? undefined}
            weekStartsOn={weekStartsOn}
            disabled={disabledDays}
            autoFocus
            onSelect={(day: Date | undefined) => {
              onChange(day ?? null);
              setOpen(false);
            }}
          />
        </PopoverContent>
      </Popover>
      {clearable && value && !disabled && (
        <IconButton label={t("clear_date")} size="icon" onClick={() => onChange(null)}>
          <X className="xs-ic" aria-hidden="true" />
        </IconButton>
      )}
    </div>
  );
}
