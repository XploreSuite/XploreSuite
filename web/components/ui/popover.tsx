// SPDX-License-Identifier: AGPL-3.0-only
"use client";

import * as React from "react";
import * as PopoverPrimitive from "@radix-ui/react-popover";
import { cn } from "@/lib/cn";

// XploreSuite Popover. Look: styles/overlays.css (.xs-popover): the menu's surface (soft control
// border, card radius, pop shadow) with --xs-motion-menu on open and close (Radix data-state).
// Width and padding stay layout classes, so a caller's class (w-80, p-0) still sets them.
//
// Radix: focus moves in on open and back to the trigger on close, Escape and an outside
// click close it, the trigger carries aria-expanded / aria-controls. Collision-aware,
// mirrored in RTL.

const Popover = PopoverPrimitive.Root;
const PopoverTrigger = PopoverPrimitive.Trigger;
const PopoverAnchor = PopoverPrimitive.Anchor;
const PopoverClose = PopoverPrimitive.Close;

const PopoverContent = React.forwardRef<
  React.ComponentRef<typeof PopoverPrimitive.Content>,
  React.ComponentPropsWithoutRef<typeof PopoverPrimitive.Content>
>(({ className, align = "center", sideOffset = 4, collisionPadding = 8, ...props }, ref) => (
  <PopoverPrimitive.Portal>
    <PopoverPrimitive.Content
      ref={ref}
      data-slot="popover-content"
      align={align}
      sideOffset={sideOffset}
      collisionPadding={collisionPadding}
      className={cn(
        "xs-popover",
        "z-50 w-72 max-w-[var(--radix-popover-content-available-width)] p-3",
        className
      )}
      {...props}
    />
  </PopoverPrimitive.Portal>
));
PopoverContent.displayName = "PopoverContent";

/** A popover card drawn open where it stands (the gallery, previews), without Radix. */
/**
 * The popover surface drawn in place. `fill`: it takes the whole window on a phone (the caller
 * places it, e.g. fixed inset-0 xs-below-bar), so no card radius, border or shadow.
 */
const PopoverPanel = React.forwardRef<HTMLDivElement, React.HTMLAttributes<HTMLDivElement> & { fill?: boolean }>(({ className, fill, ...props }, ref) => (
  <div ref={ref} role="dialog" data-fill={fill ? "" : undefined} className={cn("xs-popover", "w-72 p-3", className)} {...props} />
));
PopoverPanel.displayName = "PopoverPanel";

export { Popover, PopoverTrigger, PopoverAnchor, PopoverClose, PopoverContent, PopoverPanel };
