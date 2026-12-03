// SPDX-License-Identifier: AGPL-3.0-only
"use client";

import * as React from "react";
import * as CheckboxPrimitive from "@radix-ui/react-checkbox";
import { Check, Minus } from "@/components/icons";
import { cn } from "@/lib/cn";
import { CONTROL_TRANSITION, FOCUS_RING } from "@/components/ui/control-styles";

/**
 * A checkbox (role="checkbox", Space toggles). `checked="indeterminate"` draws the dash and
 * sets aria-checked="mixed". Name it with a Label (htmlFor = its id) or aria-label.
 */
const Checkbox = React.forwardRef<
  React.ComponentRef<typeof CheckboxPrimitive.Root>,
  React.ComponentPropsWithoutRef<typeof CheckboxPrimitive.Root>
>(({ className, ...props }, ref) => (
  <CheckboxPrimitive.Root
    ref={ref}
    data-slot="checkbox"
    className={cn(
      "peer size-4 shrink-0 rounded-(--xs-r-check) border border-(--xs-c-ctrl) bg-(--xs-c-input-bg)",
      "data-[state=checked]:border-(--xs-c-primary) data-[state=checked]:bg-(--xs-c-primary) data-[state=checked]:text-(--xs-c-on-primary)",
      "data-[state=indeterminate]:border-(--xs-c-primary) data-[state=indeterminate]:bg-(--xs-c-primary) data-[state=indeterminate]:text-(--xs-c-on-primary)",
      "aria-invalid:border-(--xs-c-bad-fg) disabled:cursor-not-allowed disabled:opacity-50",
      CONTROL_TRANSITION,
      FOCUS_RING,
      className
    )}
    {...props}
  >
    <CheckboxPrimitive.Indicator className="flex items-center justify-center text-current">
      {props.checked === "indeterminate" ? <Minus className="size-3.5" aria-hidden="true" /> : <Check className="size-3.5" aria-hidden="true" />}
    </CheckboxPrimitive.Indicator>
  </CheckboxPrimitive.Root>
));
Checkbox.displayName = "Checkbox";

export { Checkbox };
