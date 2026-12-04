// SPDX-License-Identifier: AGPL-3.0-only
"use client";

import * as React from "react";
import * as SwitchPrimitive from "@radix-ui/react-switch";
import { cn } from "@/lib/cn";

export interface SwitchProps extends React.ComponentPropsWithoutRef<typeof SwitchPrimitive.Root> {
  /** A visible label beside the track; clicking it toggles too. Without it, name the switch with a Label or aria-label. */
  label?: React.ReactNode;
  size?: "sm" | "md";
}

/**
 * An on/off switch (role="switch", Space and Enter toggle), the mock's .tgl (styles/inputs.css
 * .xs-switch): a track in the control border that fills with the "on" colour, the knob sliding with
 * the theme's enter easing (the other way in RTL). Square in Crisp Grid, round elsewhere (tokens).
 */
const Switch = React.forwardRef<React.ComponentRef<typeof SwitchPrimitive.Root>, SwitchProps>(
  ({ className, label, size, ...props }, ref) => (
    <SwitchPrimitive.Root ref={ref} data-slot="switch" data-size={size} className={cn("xs-switch", className)} {...props}>
      <span className="xs-switch-track" aria-hidden="true" />
      {label ? <span>{label}</span> : null}
    </SwitchPrimitive.Root>
  ),
);
Switch.displayName = "Switch";

export { Switch };
