// SPDX-License-Identifier: AGPL-3.0-only
"use client";

import * as React from "react";
import * as CheckboxPrimitive from "@radix-ui/react-checkbox";
import { cn } from "@/lib/cn";

/**
 * A checkbox (role="checkbox", Space toggles), drawn as the mock's .chk (styles/inputs.css
 * .xs-checkbox): control border at rest, filled with the "on" colour and a tick when checked, a dash
 * for `checked="indeterminate"` (aria-checked="mixed"). Name it with a Label, CheckboxField or aria-label.
 */
const Checkbox = React.forwardRef<
  React.ComponentRef<typeof CheckboxPrimitive.Root>,
  React.ComponentPropsWithoutRef<typeof CheckboxPrimitive.Root>
>(({ className, ...props }, ref) => (
  <CheckboxPrimitive.Root ref={ref} data-slot="checkbox" className={cn("xs-checkbox", className)} {...props} />
));
Checkbox.displayName = "Checkbox";

export interface CheckboxFieldProps extends React.ComponentPropsWithoutRef<typeof CheckboxPrimitive.Root> {
  label: React.ReactNode;
  description?: React.ReactNode;
}

/** A checkbox with its label (and an optional second line) beside it; the whole row toggles it. */
const CheckboxField = React.forwardRef<React.ComponentRef<typeof CheckboxPrimitive.Root>, CheckboxFieldProps>(
  ({ label, description, className, id, disabled, ...props }, ref) => {
    const auto = React.useId();
    const cid = id ?? auto;
    return (
      <label className={cn("xs-check", className)} htmlFor={cid} data-disabled={disabled ? "" : undefined}>
        <Checkbox
          ref={ref}
          id={cid}
          disabled={disabled}
          {...props}
          // Named by the label line alone; the second line is read as its description.
          aria-labelledby={description ? `${cid}-label` : props["aria-labelledby"]}
          aria-describedby={[description ? `${cid}-desc` : null, props["aria-describedby"]].filter(Boolean).join(" ") || undefined}
        />
        <span>
          <span id={`${cid}-label`}>{label}</span>
          {description ? <span id={`${cid}-desc`} className="xs-check-desc">{description}</span> : null}
        </span>
      </label>
    );
  },
);
CheckboxField.displayName = "CheckboxField";

export { Checkbox, CheckboxField };
