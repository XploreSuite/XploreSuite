// SPDX-License-Identifier: AGPL-3.0-only
import * as React from "react";
import { cn } from "@/lib/cn";
import { FIELD_SURFACE } from "@/components/ui/control-styles";

export type TextareaProps = React.TextareaHTMLAttributes<HTMLTextAreaElement>;

/** A multi-line field, drawn like Input. Name it with a Field or a Label. */
const Textarea = React.forwardRef<HTMLTextAreaElement, TextareaProps>(({ className, ...props }, ref) => (
  <textarea
    ref={ref}
    data-slot="textarea"
    className={cn(
      "flex min-h-20 w-full px-3 py-2 text-sm",
      FIELD_SURFACE,
      "placeholder:text-(--xs-c-muted)",
      className
    )}
    {...props}
  />
));
Textarea.displayName = "Textarea";

export { Textarea };
