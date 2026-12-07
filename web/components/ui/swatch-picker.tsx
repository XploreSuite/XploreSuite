// SPDX-License-Identifier: AGPL-3.0-only
"use client";

import * as React from "react";
import { cn } from "@/lib/cn";
import { SwatchDot } from "./swatch-dot";

export interface SwatchOption {
  /** What onChange gets: a palette key or a colour value. */
  value: string;
  /** The colour's name, read out (the swatch shows no text). */
  label: string;
  /** The user's colour as a CSS value (reaches the library as --xs-swatch). */
  color?: string;
  /** Or the user's tag palette class (KEYWORD_PALETTE `dot`). */
  paletteClassName?: string;
}

export interface SwatchPickerProps {
  /** The group's name ("Colour"). */
  label: string;
  /** The swatches, one array per row (shades of a palette); one row wraps. */
  rows: SwatchOption[][];
  /** The chosen value; none of the swatches when it is a colour of its own (a custom code). */
  value: string;
  onChange: (value: string) => void;
  className?: string;
  /** More under the rows, inside the group: a custom colour's ColorWell and code field. */
  children?: React.ReactNode;
  /**
   * The arrows choose as they move (default true). false: they move the focus only, and Enter,
   * Space or a click choose. For a picker in a menu or popover that closes when a colour is chosen.
   */
  followFocus?: boolean;
}

/**
 * One colour out of a palette (styles/pickers.css .xs-swatches): round swatches in rows, the chosen
 * one ringed. A radio group: Tab reaches the chosen swatch (or the first), the arrow keys move and
 * choose, Home and End go to the ends. The colours are data; the ring and focus are the library's.
 *
 * ```tsx
 * <SwatchPicker label={t("color")} rows={rows} value={color} onChange={setColor} />
 * ```
 */
export function SwatchPicker({ label, rows, value, onChange, className, children, followFocus = true }: SwatchPickerProps) {
  const flat = React.useMemo(() => rows.flat(), [rows]);
  const refs = React.useRef(new Map<string, HTMLButtonElement>());
  const chosen = flat.findIndex((option) => option.value === value);
  const tabStop = chosen >= 0 ? chosen : 0;

  const go = (index: number) => {
    const option = flat[(index + flat.length) % flat.length];
    if (!option) return;
    if (followFocus) onChange(option.value);
    refs.current.get(option.value)?.focus();
  };

  const onKeyDown = (event: React.KeyboardEvent<HTMLButtonElement>, index: number) => {
    const rtl = getComputedStyle(event.currentTarget).direction === "rtl";
    const next = { ArrowRight: rtl ? -1 : 1, ArrowLeft: rtl ? 1 : -1, ArrowDown: 1, ArrowUp: -1 }[event.key];
    if (next !== undefined) go(index + next);
    else if (event.key === "Home") go(0);
    else if (event.key === "End") go(flat.length - 1);
    else if (!followFocus && (event.key === "Enter" || event.key === " ")) onChange(flat[index].value);
    else return;
    event.preventDefault();
  };

  let index = -1;
  return (
    <div role="radiogroup" aria-label={label} data-slot="swatch-picker" className={cn("xs-swatches", className)}>
      {rows.map((row, r) => (
        <div key={r} className="xs-swatch-row">
          {row.map((option) => {
            index += 1;
            const at = index;
            const checked = option.value === value;
            return (
              <button
                key={option.value}
                ref={(el) => { if (el) refs.current.set(option.value, el); else refs.current.delete(option.value); }}
                type="button"
                role="radio"
                aria-checked={checked}
                aria-label={option.label}
                title={option.label}
                tabIndex={at === tabStop ? 0 : -1}
                className="xs-swatch"
                onClick={() => onChange(option.value)}
                onKeyDown={(e) => onKeyDown(e, at)}
              >
                <SwatchDot color={option.color} paletteClassName={option.paletteClassName} />
              </button>
            );
          })}
        </div>
      ))}
      {children}
    </div>
  );
}

export type ColorWellProps = Omit<React.InputHTMLAttributes<HTMLInputElement>, "type">;

/**
 * The browser's colour dialog as a library control (styles/pickers.css .xs-color-well): a small
 * framed well in the colour. Name it with aria-label or a Label.
 */
export const ColorWell = React.forwardRef<HTMLInputElement, ColorWellProps>(function ColorWell({ className, ...props }, ref) {
  return <input ref={ref} type="color" data-slot="color-well" className={cn("xs-color-well", className)} {...props} />;
});
