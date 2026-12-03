// SPDX-License-Identifier: AGPL-3.0-only
"use client";

import * as React from "react";
import { useTranslations } from "next-intl";
import { CalendarEvent, X } from "@/components/icons";
import { Button } from "@/components/ui/button";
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
  id?: string;
  "aria-invalid"?: boolean;
  "aria-describedby"?: string;
  "aria-labelledby"?: string;
  "aria-label"?: string;
}

/**
 * One day, picked from a calendar in a popover: a field-looking button that says the date,
 * the calendar opens with the chosen day focused, Enter picks, Escape closes; focus returns to
 * the button. Name it with a Field (it passes id / aria-describedby through).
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
  ...aria
}: DatePickerProps) {
  const t = useTranslations("xs_ui");
  const [open, setOpen] = React.useState(false);
  return (
    <div className={cn("flex w-full items-center gap-1", className)}>
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger asChild>
          <Button
            {...aria}
            type="button"
            variant="field"
            disabled={disabled}
            aria-haspopup="dialog"
            className={cn("h-10 flex-1 px-3", !value && "text-(--xs-c-muted)")}
          >
            <span className="truncate">{value ? format(value) : placeholder ?? t("pick_date")}</span>
            <CalendarEvent className="size-4 shrink-0 text-(--xs-c-muted)" aria-hidden="true" />
          </Button>
        </PopoverTrigger>
        <PopoverContent align="start" className="w-auto p-0">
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
        <Button type="button" variant="ghost" size="icon-sm" aria-label={t("clear_date")} title={t("clear_date")} onClick={() => onChange(null)}>
          <X aria-hidden="true" />
        </Button>
      )}
    </div>
  );
}
