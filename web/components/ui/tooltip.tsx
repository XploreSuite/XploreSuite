// SPDX-License-Identifier: AGPL-3.0-only
"use client";

import * as React from "react";
import * as TooltipPrimitive from "@radix-ui/react-tooltip";
import { cn } from "@/lib/cn";

// Radix: shown on hover and on keyboard focus, hidden by Escape, tied to the trigger with
// aria-describedby. A tooltip only repeats or explains: the trigger needs its own name.
// Drawn in the toast colours (an inverse chip that reads on every surface): styles/overlays.css
// .xs-tooltip, fading in and out with the theme's fast duration.

function TooltipProvider({ delayDuration = 300, ...props }: React.ComponentProps<typeof TooltipPrimitive.Provider>) {
  return <TooltipPrimitive.Provider delayDuration={delayDuration} {...props} />;
}

/** A tooltip; works without a TooltipProvider above it (it brings its own). */
function Tooltip(props: React.ComponentProps<typeof TooltipPrimitive.Root>) {
  return (
    <TooltipProvider>
      <TooltipPrimitive.Root {...props} />
    </TooltipProvider>
  );
}

const TooltipTrigger = TooltipPrimitive.Trigger;

const TooltipContent = React.forwardRef<
  React.ComponentRef<typeof TooltipPrimitive.Content>,
  React.ComponentPropsWithoutRef<typeof TooltipPrimitive.Content>
>(({ className, sideOffset = 6, collisionPadding = 8, ...props }, ref) => (
  <TooltipPrimitive.Portal>
    <TooltipPrimitive.Content
      ref={ref}
      data-slot="tooltip-content"
      sideOffset={sideOffset}
      collisionPadding={collisionPadding}
      className={cn("xs-tooltip", "z-[70] max-w-xs", className)}
      {...props}
    />
  </TooltipPrimitive.Portal>
));
TooltipContent.displayName = "TooltipContent";

/** A tooltip drawn shown where it stands (the gallery), without Radix. */
function TooltipPanel({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) {
  return <div role="tooltip" className={cn("xs-tooltip", "max-w-xs", className)} {...props} />;
}

export { Tooltip, TooltipTrigger, TooltipContent, TooltipProvider, TooltipPanel };
