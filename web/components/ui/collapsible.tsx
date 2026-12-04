// SPDX-License-Identifier: AGPL-3.0-only
"use client";

import * as React from "react";
import * as CollapsiblePrimitive from "@radix-ui/react-collapsible";
import { ChevronRight } from "@/components/icons";
import { cn } from "@/lib/cn";

// Radix: the trigger is a button with aria-expanded / aria-controls; Enter and Space toggle.
// The content fades in from the theme's view offset when it opens (styles/data.css .xs-collapsible).

const Collapsible = CollapsiblePrimitive.Root;
const CollapsibleTrigger = CollapsiblePrimitive.CollapsibleTrigger;

const CollapsibleContent = React.forwardRef<
  React.ComponentRef<typeof CollapsiblePrimitive.CollapsibleContent>,
  React.ComponentPropsWithoutRef<typeof CollapsiblePrimitive.CollapsibleContent>
>(({ className, ...props }, ref) => (
  <CollapsiblePrimitive.CollapsibleContent ref={ref} data-slot="collapsible-content" className={cn("xs-collapsible", className)} {...props} />
));
CollapsibleContent.displayName = "CollapsibleContent";

/** The library's disclosure trigger: label and a chevron that turns when open (.xs-disclosure). */
const DisclosureTrigger = React.forwardRef<
  React.ComponentRef<typeof CollapsiblePrimitive.CollapsibleTrigger>,
  React.ComponentPropsWithoutRef<typeof CollapsiblePrimitive.CollapsibleTrigger>
>(({ className, children, ...props }, ref) => (
  <CollapsiblePrimitive.CollapsibleTrigger ref={ref} data-slot="disclosure" className={cn("xs-disclosure", className)} {...props}>
    <ChevronRight className="xs-ic" data-size="sm" aria-hidden />
    {children}
  </CollapsiblePrimitive.CollapsibleTrigger>
));
DisclosureTrigger.displayName = "DisclosureTrigger";

export { Collapsible, CollapsibleTrigger, CollapsibleContent, DisclosureTrigger };
