// SPDX-License-Identifier: AGPL-3.0-only
"use client";

import * as React from "react";
import { Check, X } from "@/components/icons";
import { cn } from "@/lib/cn";

interface ChipBase {
  children: React.ReactNode;
  /** A leading icon (decorative). */
  icon?: React.ReactNode;
  disabled?: boolean;
  /** Part of a choice that is in error (a required pick missing): the field's bad border. Tie the error text with aria-describedby. */
  invalid?: boolean;
  /** sm: a compact chip inside a denser control (the "optional" toggle on an attendee's chip). */
  size?: "sm" | "md";
  className?: string;
}

export interface FilterChipProps extends ChipBase, Omit<React.ButtonHTMLAttributes<HTMLButtonElement>, "children" | "onChange"> {
  /** A filter chip: a toggle button (aria-pressed); a tick shows when it is on. */
  selected: boolean;
  onSelectedChange?: (selected: boolean) => void;
  onRemove?: never;
}

export interface RemovableChipProps extends ChipBase, Omit<React.HTMLAttributes<HTMLSpanElement>, "children"> {
  selected?: never;
  /** A removable chip (a recipient, an applied filter): its × button removes it. Backspace or Delete on the × too. */
  onRemove: () => void;
  /** The × button's name; default "Remove <text>" when the text is a string. */
  removeLabel?: string;
}

export interface StaticChipProps extends ChipBase, Omit<React.HTMLAttributes<HTMLSpanElement>, "children"> {
  selected?: never;
  onRemove?: never;
}

export type ChipProps = FilterChipProps | RemovableChipProps | StaticChipProps;

/**
 * A compact pill for filters and picked values (styles/data.css .xs-chip): a filter chip is a toggle
 * button with aria-pressed; a removable chip has its own named × button. A plain chip is static text.
 */
const Chip = React.forwardRef<HTMLElement, ChipProps>((props, ref) => {
  if ("selected" in props && props.selected !== undefined) {
    const { selected, onSelectedChange, icon, children, disabled, invalid, size, className, onClick, type = "button", ...rest } = props as FilterChipProps;
    return (
      <button
        ref={ref as React.Ref<HTMLButtonElement>}
        type={type}
        data-slot="chip"
        data-size={size === "sm" ? "sm" : undefined}
        aria-pressed={selected}
        aria-invalid={invalid || undefined}
        data-invalid={invalid ? "" : undefined}
        disabled={disabled}
        className={cn("xs-chip", className)}
        onClick={(e) => {
          onClick?.(e);
          if (!e.defaultPrevented) onSelectedChange?.(!selected);
        }}
        {...rest}
      >
        {selected ? <Check className="xs-ic xs-chip-check" aria-hidden /> : icon}
        <span>{children}</span>
      </button>
    );
  }
  if ("onRemove" in props && props.onRemove) {
    const { onRemove, removeLabel, icon, children, disabled, invalid, size, className, ...rest } = props as RemovableChipProps;
    const name = removeLabel ?? (typeof children === "string" ? `Remove ${children}` : "Remove");
    return (
      <span ref={ref as React.Ref<HTMLSpanElement>} data-slot="chip" data-size={size === "sm" ? "sm" : undefined} data-removable="" data-disabled={disabled ? "" : undefined} data-invalid={invalid ? "" : undefined} className={cn("xs-chip", className)} {...rest}>
        {icon}
        <span>{children}</span>
        <button
          type="button"
          className="xs-chip-remove"
          aria-label={name}
          title={name}
          disabled={disabled}
          onClick={onRemove}
          onKeyDown={(e) => {
            if (e.key === "Backspace" || e.key === "Delete") {
              e.preventDefault();
              onRemove();
            }
          }}
        >
          <X className="xs-ic" aria-hidden />
        </button>
      </span>
    );
  }
  const { icon, children, disabled, invalid, size, className, ...rest } = props as StaticChipProps;
  return (
    <span ref={ref as React.Ref<HTMLSpanElement>} data-slot="chip" data-size={size === "sm" ? "sm" : undefined} data-disabled={disabled ? "" : undefined} data-invalid={invalid ? "" : undefined} className={cn("xs-chip", className)} {...rest}>
      {icon}
      <span>{children}</span>
    </span>
  );
});
Chip.displayName = "Chip";

/** A wrapping row of chips; give it a label when it is a set of filters. */
function ChipGroup({ label, className, ...props }: React.HTMLAttributes<HTMLDivElement> & { label?: string }) {
  return <div role={label ? "group" : undefined} aria-label={label} className={cn("xs-chips", className)} {...props} />;
}

export { Chip, ChipGroup };
