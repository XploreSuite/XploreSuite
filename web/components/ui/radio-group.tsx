// SPDX-License-Identifier: AGPL-3.0-only
"use client";

import * as React from "react";
import { cn } from "@/lib/cn";

interface RadioGroupContextValue {
  name: string;
  value: string | undefined;
  select: (value: string) => void;
  disabled: boolean;
  required: boolean;
  invalid: boolean;
  variant: "default" | "card";
  describedBy: string | undefined;
}

const RadioGroupContext = React.createContext<RadioGroupContextValue | null>(null);

export interface RadioGroupProps extends Omit<React.FieldsetHTMLAttributes<HTMLFieldSetElement>, "onChange" | "defaultValue"> {
  /** The group's name, drawn as the legend (it names every radio in it). */
  label: React.ReactNode;
  /** Keep the legend for screen readers only. */
  hideLabel?: boolean;
  /** One line under the options, read with the group. Hidden while there is an error. */
  hint?: React.ReactNode;
  /** The error under the options: read with the group, announced, and marks it invalid. */
  error?: React.ReactNode;
  value?: string;
  defaultValue?: string;
  onValueChange?: (value: string) => void;
  /** The radios' form name; one is made up when not given. */
  name?: string;
  required?: boolean;
  disabled?: boolean;
  orientation?: "vertical" | "horizontal";
  /** card: each option is a bordered tile (a plan, a delivery slot) that fills when chosen. */
  variant?: "default" | "card";
  children: React.ReactNode;
}

/**
 * One choice from a few, as native radios in a fieldset (styles/inputs.css .xs-fieldset
 * .xs-radio): the legend names the group, the hint or error is tied to it with
 * aria-describedby, Tab enters at the chosen radio and the arrow keys move and choose
 * (the other way round in a right-to-left language), skipping disabled ones.
 *
 * ```tsx
 * <RadioGroup label="Payment" value={pay} onValueChange={setPay}>
 *   <Radio value="bank" label="Bank transfer on delivery" />
 *   <Radio value="upi" label="UPI" description="Paid on the delivery app" />
 * </RadioGroup>
 * ```
 */
export const RadioGroup = React.forwardRef<HTMLFieldSetElement, RadioGroupProps>(
  (
    {
      label,
      hideLabel,
      hint,
      error,
      value: valueProp,
      defaultValue,
      onValueChange,
      name,
      required = false,
      disabled = false,
      orientation = "vertical",
      variant = "default",
      className,
      children,
      onKeyDown,
      "aria-describedby": describedByProp,
      ...props
    },
    ref,
  ) => {
    const autoId = React.useId();
    const noteId = `${autoId}-note`;
    const [inner, setInner] = React.useState(defaultValue);
    const controlled = valueProp !== undefined;
    const value = controlled ? valueProp : inner;
    const note = error || hint;
    const describedBy = [describedByProp, note ? noteId : null].filter(Boolean).join(" ") || undefined;

    const select = React.useCallback(
      (next: string) => {
        if (!controlled) setInner(next);
        onValueChange?.(next);
      },
      [controlled, onValueChange],
    );

    const ctx = React.useMemo<RadioGroupContextValue>(
      () => ({ name: name ?? `${autoId}-radio`, value, select, disabled, required, invalid: !!error, variant, describedBy }),
      [name, autoId, value, select, disabled, required, error, variant, describedBy],
    );

    // The arrow keys move and choose, as browsers do for a radio group, but the same in every
    // browser and in tests, and mirrored in a right-to-left language.
    const handleKeyDown = (e: React.KeyboardEvent<HTMLFieldSetElement>) => {
      onKeyDown?.(e);
      if (e.defaultPrevented) return;
      const target = e.target as HTMLElement;
      if (!(target instanceof HTMLInputElement) || target.type !== "radio") return;
      const rtl = getComputedStyle(e.currentTarget).direction === "rtl";
      let delta = 0;
      if (e.key === "ArrowDown") delta = 1;
      else if (e.key === "ArrowUp") delta = -1;
      else if (e.key === "ArrowRight") delta = rtl ? -1 : 1;
      else if (e.key === "ArrowLeft") delta = rtl ? 1 : -1;
      if (!delta) return;
      const radios = Array.from(e.currentTarget.querySelectorAll<HTMLInputElement>('input[type="radio"]')).filter(
        (r) => r.name === ctx.name && !r.disabled,
      );
      const at = radios.indexOf(target);
      if (at < 0 || radios.length === 0) return;
      e.preventDefault();
      const next = radios[(at + delta + radios.length) % radios.length];
      next.focus();
      select(next.value);
    };

    return (
      <fieldset
        ref={ref}
        className={cn("xs-fieldset xs-radio-group", className)}
        data-orientation={orientation}
        data-variant={variant}
        data-invalid={error ? "" : undefined}
        data-slot="radio-group"
        disabled={disabled}
        aria-describedby={describedBy}
        onKeyDown={handleKeyDown}
        {...props}
      >
        <legend className={hideLabel ? "xs-sr" : "xs-label"}>
          {label}
          {required && <span className="xs-label-req" aria-hidden="true">*</span>}
        </legend>
        <RadioGroupContext.Provider value={ctx}>
          <div className="xs-radio-options">{children}</div>
        </RadioGroupContext.Provider>
        {error ? (
          <p id={noteId} role="alert" className="xs-error">{error}</p>
        ) : hint ? (
          <p id={noteId} className="xs-hint">{hint}</p>
        ) : null}
      </fieldset>
    );
  },
);
RadioGroup.displayName = "RadioGroup";

export interface RadioProps extends Omit<React.InputHTMLAttributes<HTMLInputElement>, "type" | "value" | "children"> {
  value: string;
  label: React.ReactNode;
  /** A second, muted line under the label. */
  description?: React.ReactNode;
}

/**
 * One option of a RadioGroup: a native radio with its label beside it (the whole row picks it).
 * Outside a RadioGroup it is a plain named radio (pass name / checked yourself).
 */
export const Radio = React.forwardRef<HTMLInputElement, RadioProps>(({ value, label, description, disabled, className, id, onChange, ...props }, ref) => {
  const group = React.useContext(RadioGroupContext);
  const autoId = React.useId();
  const rid = id ?? autoId;
  const descId = description ? `${rid}-desc` : undefined;
  const isDisabled = disabled || group?.disabled;
  const card = group?.variant === "card";
  const checked = group ? group.value === value : props.checked;
  return (
    <label
      htmlFor={rid}
      className={cn("xs-check", card && "xs-radio-card", className)}
      data-disabled={isDisabled ? "" : undefined}
      data-slot="radio"
    >
      <input
        ref={ref}
        id={rid}
        type="radio"
        className="xs-radio"
        value={value}
        disabled={isDisabled}
        // Named by the label line alone; the description is read as a description.
        aria-labelledby={description ? `${rid}-label` : undefined}
        aria-describedby={descId}
        {...(group
          ? {
              name: group.name,
              checked,
              required: group.required,
              "aria-invalid": group.invalid || undefined,
              onChange: (e: React.ChangeEvent<HTMLInputElement>) => {
                onChange?.(e);
                group.select(value);
              },
            }
          : { onChange })}
        {...props}
      />
      <span>
        <span id={`${rid}-label`} className={card ? "xs-check-title" : undefined}>{label}</span>
        {description ? <span id={descId} className="xs-check-desc">{description}</span> : null}
      </span>
    </label>
  );
});
Radio.displayName = "Radio";
