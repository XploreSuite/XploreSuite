// SPDX-License-Identifier: AGPL-3.0-only
"use client";

import * as React from "react";
import * as SwitchPrimitive from "@radix-ui/react-switch";
import { cn } from "@/lib/cn";
import { CONTROL_TRANSITION, FOCUS_RING } from "@/components/ui/control-styles";

/** An on/off switch (role="switch", Space and Enter toggle). Name it with a Label or aria-label. */
const Switch = React.forwardRef<
  React.ComponentRef<typeof SwitchPrimitive.Root>,
  React.ComponentPropsWithoutRef<typeof SwitchPrimitive.Root>
>(({ className, ...props }, ref) => (
  <SwitchPrimitive.Root
    ref={ref}
    data-slot="switch"
    className={cn(
      "peer inline-flex h-5 w-9 shrink-0 cursor-pointer items-center rounded-full border-2 border-transparent",
      "data-[state=checked]:bg-(--xs-c-primary) data-[state=unchecked]:bg-(--xs-c-ctrl)",
      "disabled:cursor-not-allowed disabled:opacity-50",
      CONTROL_TRANSITION,
      FOCUS_RING,
      className
    )}
    {...props}
  >
    <SwitchPrimitive.Thumb
      data-slot="switch-thumb"
      className={cn(
        "pointer-events-none block size-4 rounded-full bg-(--xs-c-surface) shadow-(--xs-shadow-pop)",
        "transition-transform duration-(--xs-dur-fast) ease-(--xs-ease-standard)",
        // RTL: the thumb travels the other way.
        "data-[state=unchecked]:translate-x-0 data-[state=checked]:translate-x-4 rtl:data-[state=checked]:-translate-x-4"
      )}
    />
  </SwitchPrimitive.Root>
));
Switch.displayName = "Switch";

export { Switch };
