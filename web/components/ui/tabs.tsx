// SPDX-License-Identifier: AGPL-3.0-only
"use client";

import * as React from "react";
import * as TabsPrimitive from "@radix-ui/react-tabs";
import { cn } from "@/lib/cn";
import { CONTROL_TRANSITION, FOCUS_RING } from "@/components/ui/control-styles";

// Radix: role tablist/tab/tabpanel, arrow keys move between tabs (reversed in RTL), Home/End.

const Tabs = TabsPrimitive.Root;

const TabsList = React.forwardRef<
  React.ComponentRef<typeof TabsPrimitive.List>,
  React.ComponentPropsWithoutRef<typeof TabsPrimitive.List>
>(({ className, ...props }, ref) => (
  <TabsPrimitive.List
    ref={ref}
    data-slot="tabs-list"
    className={cn(
      "inline-flex h-9 w-fit items-center justify-center gap-1 rounded-(--xs-r-control) bg-(--xs-c-surface2) p-1 text-(--xs-c-muted)",
      className
    )}
    {...props}
  />
));
TabsList.displayName = "TabsList";

const TabsTrigger = React.forwardRef<
  React.ComponentRef<typeof TabsPrimitive.Trigger>,
  React.ComponentPropsWithoutRef<typeof TabsPrimitive.Trigger>
>(({ className, ...props }, ref) => (
  <TabsPrimitive.Trigger
    ref={ref}
    data-slot="tabs-trigger"
    className={cn(
      "inline-flex h-full items-center justify-center gap-1.5 whitespace-nowrap rounded-(--xs-r-btn) px-3 text-sm font-medium",
      "hover:text-(--xs-c-text) data-[state=active]:bg-(--xs-c-surface) data-[state=active]:text-(--xs-c-text) data-[state=active]:shadow-(--xs-shadow-pop)",
      "disabled:pointer-events-none disabled:opacity-50 [&_svg]:size-4",
      CONTROL_TRANSITION,
      FOCUS_RING,
      className
    )}
    {...props}
  />
));
TabsTrigger.displayName = "TabsTrigger";

const TabsContent = React.forwardRef<
  React.ComponentRef<typeof TabsPrimitive.Content>,
  React.ComponentPropsWithoutRef<typeof TabsPrimitive.Content>
>(({ className, ...props }, ref) => (
  <TabsPrimitive.Content ref={ref} data-slot="tabs-content" className={cn("mt-2", FOCUS_RING, className)} {...props} />
));
TabsContent.displayName = "TabsContent";

export { Tabs, TabsList, TabsTrigger, TabsContent };
