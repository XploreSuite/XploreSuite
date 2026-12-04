// SPDX-License-Identifier: AGPL-3.0-only
"use client";

import * as React from "react";
import { cn } from "@/lib/cn";

type ControlProps = {
  id?: string;
  "aria-describedby"?: string;
  "aria-invalid"?: boolean | "true" | "false";
  "aria-required"?: boolean | "true" | "false";
};

export interface FieldProps {
  /** The visible label. It names the control, so a placeholder never has to. */
  label: React.ReactNode;
  /** One line under the control, read with it. Hidden while there is an error. */
  hint?: React.ReactNode;
  /** The error under the control: read with it, announced, and marks it invalid. */
  error?: React.ReactNode;
  /** Draws the asterisk and sets aria-required on the control. */
  required?: boolean;
  /** A word after the label for an optional field, e.g. t("optional"). */
  optional?: React.ReactNode;
  /** Keep the label for screen readers only (a field whose look already says what it is). */
  hideLabel?: boolean;
  className?: string;
  labelClassName?: string;
  /**
   * The one control: Input, Textarea, a native select, SearchField, TimeField / TimePicker,
   * DatePicker, Combobox / SearchableSelect, Slider, OtpField, FileDrop, or a Select (its
   * SelectTrigger takes the id and descriptions from the field). A RadioGroup, CheckboxField or
   * Switch names itself (legend / its own label) and does not go in a Field.
   */
  children: React.ReactElement;
}

export interface FieldControlContextValue {
  id: string;
  "aria-describedby"?: string;
  "aria-invalid"?: true;
  "aria-required"?: true;
}

const FieldControlContext = React.createContext<FieldControlContextValue | null>(null);

/**
 * The surrounding Field's id and descriptions, for a control whose focusable part is not the
 * element Field wraps (SelectTrigger inside a Select root). Null outside a Field.
 */
export function useFieldControl(): FieldControlContextValue | null {
  return React.useContext(FieldControlContext);
}

/**
 * A labelled form field: label above, control, hint or error below (the
 * plugin kit's Field, for the app). The control gets an id when it has none,
 * the label points at it, and the hint or error is tied to it with
 * aria-describedby, so a screen reader reads all three together.
 *
 * ```tsx
 * <Field label={t("title")} error={titleError}>
 *   <Input value={title} onChange={...} />
 * </Field>
 * ```
 */
export function Field({ label, hint, error, required = false, optional, hideLabel = false, className, labelClassName, children }: FieldProps) {
  const autoId = React.useId();
  const childProps = children.props as ControlProps;
  const controlId = childProps.id ?? `${autoId}-control`;
  const noteId = `${autoId}-note`;
  const note = error || hint;
  const describedBy = [childProps["aria-describedby"], note ? noteId : null].filter(Boolean).join(" ") || undefined;
  const invalid = !!error;
  const controlProps = React.useMemo<FieldControlContextValue>(
    () => ({
      id: controlId,
      "aria-describedby": describedBy,
      ...(invalid ? { "aria-invalid": true as const } : {}),
      ...(required ? { "aria-required": true as const } : {}),
    }),
    [controlId, describedBy, invalid, required],
  );
  const control = React.cloneElement(children as React.ReactElement<ControlProps>, controlProps);
  return (
    <div className={cn("xs-field", className)} data-invalid={error ? "" : undefined}>
      <label htmlFor={controlId} className={cn(hideLabel ? "xs-sr" : "xs-label", labelClassName)}>
        {label}
        {required && <span className="xs-label-req" aria-hidden="true">*</span>}
        {optional && !required && <span className="xs-label-opt">{optional}</span>}
      </label>
      <FieldControlContext.Provider value={controlProps}>{control}</FieldControlContext.Provider>
      {error ? (
        <p id={noteId} role="alert" className="xs-error">{error}</p>
      ) : hint ? (
        <p id={noteId} className="xs-hint">{hint}</p>
      ) : null}
    </div>
  );
}
