// SPDX-License-Identifier: AGPL-3.0-only
"use client";

import * as React from "react";
import * as ScrollAreaPrimitive from "@radix-ui/react-scroll-area";
import { cn } from "@/lib/cn";

/**
 * A scrolling region with thin themed scrollbars (styles/data.css .xs-scroll); the viewport keeps
 * native keyboard and wheel scrolling. Give a region that holds no focusable content `viewportTabIndex={0}`
 * and an aria-label so keyboard users can scroll it.
 */
const ScrollArea = React.forwardRef<
  React.ComponentRef<typeof ScrollAreaPrimitive.Root>,
  React.ComponentPropsWithoutRef<typeof ScrollAreaPrimitive.Root> & { viewportTabIndex?: number }
>(({ className, children, viewportTabIndex, ...props }, ref) => (
  <ScrollAreaPrimitive.Root ref={ref} data-slot="scroll-area" className={cn("xs-scroll", className)} {...props}>
    <ScrollAreaPrimitive.Viewport className="xs-scroll-viewport" tabIndex={viewportTabIndex}>
      {children}
    </ScrollAreaPrimitive.Viewport>
    <ScrollBar />
    <ScrollAreaPrimitive.Corner />
  </ScrollAreaPrimitive.Root>
));
ScrollArea.displayName = "ScrollArea";

const ScrollBar = React.forwardRef<
  React.ComponentRef<typeof ScrollAreaPrimitive.ScrollAreaScrollbar>,
  React.ComponentPropsWithoutRef<typeof ScrollAreaPrimitive.ScrollAreaScrollbar>
>(({ className, orientation = "vertical", ...props }, ref) => (
  <ScrollAreaPrimitive.ScrollAreaScrollbar ref={ref} orientation={orientation} className={cn("xs-scrollbar", className)} {...props}>
    <ScrollAreaPrimitive.ScrollAreaThumb className="xs-scroll-thumb" />
  </ScrollAreaPrimitive.ScrollAreaScrollbar>
));
ScrollBar.displayName = "ScrollBar";

export { ScrollArea, ScrollBar };
