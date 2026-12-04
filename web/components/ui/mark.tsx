// SPDX-License-Identifier: AGPL-3.0-only
import * as React from "react";
import { cn } from "@/lib/cn";

/** Highlighted words, such as a search match inside a snippet (styles/base.css .xs-mark). */
const Mark = React.forwardRef<HTMLElement, React.HTMLAttributes<HTMLElement>>(function Mark({ className, ...props }, ref) {
  return <mark ref={ref} data-slot="mark" className={cn("xs-mark", className)} {...props} />;
});

export { Mark };
