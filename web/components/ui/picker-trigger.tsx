// SPDX-License-Identifier: AGPL-3.0-only
import * as React from "react";
import { ChevronDown } from "@/components/icons";
import { cn } from "@/lib/cn";

export interface PickerTriggerProps extends Omit<React.ButtonHTMLAttributes<HTMLButtonElement>, "color"> {
  /** The current choice's colour (data: a label's `#rrggbb`); the chip is filled with it. Omit: nothing is chosen (a dashed chip). */
  swatch?: string;
  /** The readable text colour on `swatch`. */
  swatchText?: string;
  /** A leading icon (className "xs-ic"). */
  icon?: React.ReactNode;
  /** A choice is required and missing: red, pulsing (stills under reduced motion). Sets aria-invalid. */
  invalid?: boolean;
  children: React.ReactNode;
}

/**
 * The chip that shows the current choice and opens its picker (styles/pickers.css .xs-pick-trigger):
 * a classification label in its own colour, or a dashed "No label" chip. Use it as a PopoverTrigger
 * (asChild), which adds aria-haspopup / aria-expanded.
 */
const PickerTrigger = React.forwardRef<HTMLButtonElement, PickerTriggerProps>(function PickerTrigger(
  { swatch, swatchText, icon, invalid, type = "button", className, style, children, ...props },
  ref,
) {
  return (
    <button
      ref={ref}
      type={type}
      data-slot="picker-trigger"
      data-swatch={swatch ? "" : undefined}
      aria-invalid={invalid || undefined}
      className={cn("xs-pick-trigger", className)}
      style={swatch ? ({ "--xs-swatch": swatch, "--xs-swatch-fg": swatchText, ...style } as React.CSSProperties) : style}
      {...props}
    >
      {icon}
      <span>{children}</span>
      <ChevronDown className="xs-pick-trigger-chev" aria-hidden="true" />
    </button>
  );
});

export { PickerTrigger };
