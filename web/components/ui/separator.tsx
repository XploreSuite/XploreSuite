// SPDX-License-Identifier: AGPL-3.0-only
"use client";

import * as React from "react";
import * as SeparatorPrimitive from "@radix-ui/react-separator";
import { cn } from "@/lib/cn";

/**
 * A rule between groups (styles/data.css .xs-sep): the border colour, or the lighter row line with
 * tone="row". Decorative by default (hidden from screen readers); pass decorative={false} for a real separator.
 */
const Separator = React.forwardRef<
  React.ComponentRef<typeof SeparatorPrimitive.Root>,
  React.ComponentPropsWithoutRef<typeof SeparatorPrimitive.Root> & { tone?: "border" | "row" }
>(({ className, orientation = "horizontal", decorative = true, tone, ...props }, ref) => (
  <SeparatorPrimitive.Root
    ref={ref}
    data-slot="separator"
    data-tone={tone === "row" ? "row" : undefined}
    decorative={decorative}
    orientation={orientation}
    className={cn("xs-sep", className)}
    {...props}
  />
));
Separator.displayName = "Separator";

export { Separator };
