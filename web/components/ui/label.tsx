// SPDX-License-Identifier: AGPL-3.0-only
"use client";

import * as React from "react";
import * as LabelPrimitive from "@radix-ui/react-label";
import { cn } from "@/lib/cn";

/**
 * A control's visible name (styles/inputs.css .xs-label). Point it at the control with htmlFor (or
 * wrap the control). For a label + hint + error, use Field.
 */
const Label = React.forwardRef<
  React.ComponentRef<typeof LabelPrimitive.Root>,
  React.ComponentPropsWithoutRef<typeof LabelPrimitive.Root>
>(({ className, ...props }, ref) => <LabelPrimitive.Root ref={ref} data-slot="label" className={cn("xs-label", className)} {...props} />);
Label.displayName = "Label";

export { Label };
