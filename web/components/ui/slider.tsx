// SPDX-License-Identifier: AGPL-3.0-only
"use client";

import * as React from "react";
import { cn } from "@/lib/cn";

export interface SliderProps
  extends Omit<React.InputHTMLAttributes<HTMLInputElement>, "type" | "value" | "defaultValue" | "onChange" | "min" | "max" | "step"> {
  value?: number;
  defaultValue?: number;
  onValueChange?: (value: number) => void;
  onChange?: React.ChangeEventHandler<HTMLInputElement>;
  min?: number;
  max?: number;
  step?: number;
  /** A visible label above the track, with the value at the other end. Without it, name the slider with a Field or aria-label. */
  label?: React.ReactNode;
  /** Show the value (formatted) beside the label or the track. */
  showValue?: boolean;
  /** How the value reads, on screen and to a screen reader ("₹1,500", "70 %"). */
  formatValue?: (value: number) => string;
  /** Show min and max under the track (formatted). */
  showRange?: boolean;
  /** Tick marks: true for one per step, or the values to mark. */
  marks?: boolean | number[];
}

/**
 * A number in a range, as a styled native range input (styles/inputs.css .xs-slider): arrow
 * keys, Page Up/Down, Home/End, forms and RTL work as in the browser. The filled part of the
 * track follows the value (--xs-slider-fill); the value shows in an <output> tied to the input,
 * and aria-valuetext reads it the way it is shown.
 */
export const Slider = React.forwardRef<HTMLInputElement, SliderProps>(
  (
    {
      value: valueProp,
      defaultValue,
      onValueChange,
      onChange,
      min = 0,
      max = 100,
      step = 1,
      label,
      showValue = false,
      formatValue,
      showRange = false,
      marks,
      id,
      className,
      style,
      disabled,
      ...props
    },
    ref,
  ) => {
    const autoId = React.useId();
    const inputId = id ?? `${autoId}-input`;
    const labelId = `${autoId}-label`;
    const [inner, setInner] = React.useState(() => defaultValue ?? min);
    const controlled = valueProp !== undefined;
    const raw = controlled ? valueProp : inner;
    const value = Math.min(max, Math.max(min, raw));
    const span = max - min || 1;
    const fill = ((value - min) / span) * 100;
    const fmt = (v: number) => (formatValue ? formatValue(v) : String(v));

    const markValues = React.useMemo(() => {
      if (!marks) return [];
      if (Array.isArray(marks)) return marks.filter((m) => m >= min && m <= max);
      const count = Math.floor(span / step);
      // Too many marks read as a grey bar; leave them out past 50.
      if (count > 50) return [];
      return Array.from({ length: count + 1 }, (_, i) => min + i * step);
    }, [marks, min, max, step, span]);

    const input = (
      <input
        ref={ref}
        id={inputId}
        type="range"
        className={cn("xs-slider", className)}
        min={min}
        max={max}
        step={step}
        value={value}
        disabled={disabled}
        aria-labelledby={label && !props["aria-label"] && !props["aria-labelledby"] ? labelId : undefined}
        aria-valuetext={formatValue ? fmt(value) : undefined}
        style={{ ...style, ["--xs-slider-fill" as string]: `${fill}%` }}
        data-slot="slider"
        {...props}
        onChange={(e) => {
          onChange?.(e);
          const next = Number(e.target.value);
          if (!controlled) setInner(next);
          onValueChange?.(next);
        }}
      />
    );

    const output = showValue ? (
      <output htmlFor={inputId} aria-live="off">
        {fmt(value)}
      </output>
    ) : null;

    return (
      <div className="xs-slider-field" data-disabled={disabled ? "" : undefined}>
        {label ? (
          <div className="xs-slider-head">
            <label id={labelId} htmlFor={inputId} className="xs-label">
              {label}
            </label>
            {output}
          </div>
        ) : null}
        <div className={label || !output ? "xs-slider-track" : "xs-slider-row"}>
          {input}
          {!label ? output : null}
        </div>
        {markValues.length > 0 ? (
          <div className="xs-slider-marks" aria-hidden="true">
            {markValues.map((m) => (
              <span key={m} style={{ ["--xs-mark" as string]: String((m - min) / span) }} />
            ))}
          </div>
        ) : null}
        {showRange ? (
          <div className="xs-slider-ends" aria-hidden="true">
            <span>{fmt(min)}</span>
            <span>{fmt(max)}</span>
          </div>
        ) : null}
      </div>
    );
  },
);
Slider.displayName = "Slider";
