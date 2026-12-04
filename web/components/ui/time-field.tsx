// SPDX-License-Identifier: AGPL-3.0-only
"use client";

import * as React from "react";
import { useTranslations } from "next-intl";
import { Check, Clock } from "@/components/icons";
import { IconButton } from "@/components/ui/icon-button";
import { useSettingsStore } from "@/stores/settings-store";
import { cn } from "@/lib/cn";
import { formatTimeOfDay, isFinishedTimeOfDay, parseTimeOfDay, stepTimeOfDay } from "@/lib/time-of-day";

export interface TimeFieldProps
  extends Omit<React.InputHTMLAttributes<HTMLInputElement>, "value" | "onChange" | "type" | "step" | "size"> {
  /** "HH:mm" (24-hour), or "" for no time yet. */
  value: string;
  /**
   * Called with "HH:mm" once the typed text is a whole time ("15:30",
   * "1530", "2pm"), and on blur, Enter and the arrow keys.
   */
  onChange: (value: string) => void;
  /** Minutes the arrow keys move the time by. */
  step?: number;
  size?: "sm" | "md" | "lg";
}

/**
 * A time of day typed as text and shown in the app's 12- or 24-hour
 * setting. A native time input follows the browser's language instead and
 * can't be told otherwise. "14:30", "1430", "2:30 pm" and "2p" all work;
 * the arrow keys move the time by `step` minutes. Text that isn't a time is
 * marked invalid and goes back to the last time on blur. Drawn as a field
 * (styles/inputs.css .xs-input).
 *
 * Half-typed text isn't handed on: "1", "15" and "153" on the way to
 * "15:30" would each move an event's end with its start.
 */
export const TimeField = React.forwardRef<HTMLInputElement, TimeFieldProps>(
  ({ value, onChange, step = 15, size, onBlur, onKeyDown, placeholder, className, ...props }, ref) => {
    const timeFormat = useSettingsStore((s) => s.timeFormat);
    // What is being typed; null shows the value in the app's format.
    const [draft, setDraft] = React.useState<string | null>(null);
    // The last time handed on. The value can lag behind it (quiet hours wait
    // for the desktop app to answer), so the arrows step from this one, and
    // typing back to the old value still goes out.
    const committed = React.useRef(value);
    React.useEffect(() => {
      // A value set from outside (a time picked from TimePicker's list, a reset)
      // replaces what was being typed; one this field handed on does not.
      if (value !== committed.current) setDraft(null);
      committed.current = value;
    }, [value]);
    const commit = (next: string | null) => {
      if (next === null || next === committed.current) return;
      committed.current = next;
      onChange(next);
    };
    const text = draft ?? formatTimeOfDay(value, timeFormat);
    const invalid = draft !== null && draft.trim() !== "" && parseTimeOfDay(draft) === null;

    return (
      <input
        ref={ref}
        type="text"
        autoComplete="off"
        spellCheck={false}
        // "2:30 PM" stays in that order in a right-to-left language.
        dir="ltr"
        placeholder={placeholder ?? formatTimeOfDay("09:00", timeFormat)}
        data-slot="time-field"
        data-size={size}
        {...props}
        className={cn("xs-input", className)}
        value={text}
        aria-invalid={invalid || props["aria-invalid"] || undefined}
        onChange={(event) => {
          setDraft(event.target.value);
          if (isFinishedTimeOfDay(event.target.value)) commit(parseTimeOfDay(event.target.value));
        }}
        onBlur={(event) => {
          if (draft !== null) commit(parseTimeOfDay(draft));
          setDraft(null);
          onBlur?.(event);
        }}
        onKeyDown={(event) => {
          onKeyDown?.(event);
          if (event.defaultPrevented) return;
          if (event.key === "Enter") {
            // Before the editor's Ctrl+Enter save, which runs after this.
            if (draft !== null) commit(parseTimeOfDay(draft));
            setDraft(null);
          } else if ((event.key === "ArrowUp" || event.key === "ArrowDown") && !event.altKey) {
            event.preventDefault();
            const from = (draft !== null ? parseTimeOfDay(draft) : null) ?? committed.current;
            setDraft(null);
            commit(stepTimeOfDay(from, event.key === "ArrowUp" ? step : -step));
          }
        }}
      />
    );
  },
);
TimeField.displayName = "TimeField";

export interface TimePickerProps extends TimeFieldProps {
  /** Minutes between the times in the list (30 by default). */
  listStep?: number;
}

function toMinutes(value: string): number | null {
  const m = /^(\d{2}):(\d{2})$/.exec(value);
  return m ? Number(m[1]) * 60 + Number(m[2]) : null;
}

/**
 * A TimeField with a list of times beside it: type a time, or open the list with the clock
 * button or Alt+Down and pick one (Up/Down move, Enter picks, Escape closes). The input is the
 * combobox (role combobox, aria-activedescendant), so a screen reader hears the highlighted
 * time while focus stays in the field. Times show in the app's 12- or 24-hour setting.
 */
export const TimePicker = React.forwardRef<HTMLInputElement, TimePickerProps>(
  ({ listStep = 30, value, onChange, onKeyDown, onBlur, disabled, className, id, ...props }, ref) => {
    const t = useTranslations("xs_inputs");
    const timeFormat = useSettingsStore((s) => s.timeFormat);
    const [open, setOpen] = React.useState(false);
    const [active, setActive] = React.useState(0);
    const rootRef = React.useRef<HTMLDivElement>(null);
    const listRef = React.useRef<HTMLUListElement>(null);
    const autoId = React.useId();
    const listId = `${autoId}-times`;

    const times = React.useMemo(() => {
      const step = Math.max(5, Math.min(240, Math.round(listStep)));
      const out: string[] = [];
      for (let m = 0; m < 24 * 60; m += step) out.push(`${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`);
      return out;
    }, [listStep]);

    // The time at or just after the value, so the list opens where the user is.
    const nearest = React.useCallback(
      (v: string) => {
        const mins = toMinutes(v);
        if (mins === null) return 0;
        const i = times.findIndex((x) => (toMinutes(x) ?? 0) >= mins);
        return i < 0 ? times.length - 1 : i;
      },
      [times],
    );

    const show = () => {
      if (disabled) return;
      setActive(nearest(value));
      setOpen(true);
    };
    const pick = (v: string) => {
      setOpen(false);
      if (v !== value) onChange(v);
    };

    React.useEffect(() => {
      if (!open) return;
      listRef.current?.querySelector<HTMLElement>(`[data-index="${active}"]`)?.scrollIntoView({ block: "nearest" });
    }, [open, active]);

    React.useEffect(() => {
      if (!open) return;
      const doc = rootRef.current?.ownerDocument ?? document;
      const onDown = (e: MouseEvent) => {
        if (rootRef.current && !rootRef.current.contains(e.target as Node)) setOpen(false);
      };
      doc.addEventListener("mousedown", onDown);
      return () => doc.removeEventListener("mousedown", onDown);
    }, [open]);

    return (
      <div ref={rootRef} className={cn("xs-combo xs-timepicker", className)} data-slot="time-picker">
        <div className="xs-input-wrap" data-has-trail="">
          <TimeField
            ref={ref}
            id={id}
            {...props}
            disabled={disabled}
            value={value}
            onChange={(v) => {
              onChange(v);
              if (open) setActive(nearest(v));
            }}
            role="combobox"
            aria-autocomplete="none"
            aria-haspopup="listbox"
            aria-expanded={open}
            aria-controls={open ? listId : undefined}
            aria-activedescendant={open ? `${listId}-${active}` : undefined}
            onBlur={(e) => {
              onBlur?.(e);
              if (!rootRef.current?.contains(e.relatedTarget as Node | null)) setOpen(false);
            }}
            onKeyDown={(e) => {
              onKeyDown?.(e);
              if (e.defaultPrevented) return;
              if (!open) {
                if (e.key === "ArrowDown" && e.altKey) {
                  e.preventDefault();
                  show();
                }
                return;
              }
              switch (e.key) {
                case "ArrowDown":
                  e.preventDefault();
                  setActive((i) => Math.min(times.length - 1, i + 1));
                  break;
                case "ArrowUp":
                  e.preventDefault();
                  if (e.altKey) setOpen(false);
                  else setActive((i) => Math.max(0, i - 1));
                  break;
                case "PageDown":
                  e.preventDefault();
                  setActive((i) => Math.min(times.length - 1, i + 4));
                  break;
                case "PageUp":
                  e.preventDefault();
                  setActive((i) => Math.max(0, i - 4));
                  break;
                case "Enter":
                  e.preventDefault();
                  pick(times[active]);
                  break;
                case "Escape":
                  e.preventDefault();
                  e.stopPropagation();
                  setOpen(false);
                  break;
                case "Tab":
                  setOpen(false);
                  break;
              }
            }}
          />
          <span data-slot="trail">
            <IconButton
              label={t("show_times")}
              size="icon-sm"
              tabIndex={-1}
              disabled={disabled}
              aria-expanded={open}
              aria-controls={open ? listId : undefined}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => (open ? setOpen(false) : show())}
            >
              <Clock className="xs-ic" aria-hidden="true" />
            </IconButton>
          </span>
        </div>
        {open && (
          <div className="xs-listbox" data-animate="">
            <ul ref={listRef} id={listId} role="listbox" aria-label={t("times")} className="xs-listbox-viewport">
              {times.map((time, index) => (
                <li
                  key={time}
                  id={`${listId}-${index}`}
                  data-index={index}
                  role="option"
                  aria-selected={time === value}
                  data-active={index === active ? "" : undefined}
                  className="xs-option"
                  onMouseMove={() => setActive(index)}
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => pick(time)}
                >
                  <span className="xs-option-text" dir="ltr">
                    <span>{formatTimeOfDay(time, timeFormat)}</span>
                  </span>
                  <span className="xs-option-check">{time === value && <Check className="xs-ic" aria-hidden="true" />}</span>
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>
    );
  },
);
TimePicker.displayName = "TimePicker";
