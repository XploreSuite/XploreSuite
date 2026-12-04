// SPDX-License-Identifier: AGPL-3.0-only
import * as React from "react";
import { cn } from "@/lib/cn";

export interface TextareaProps extends React.TextareaHTMLAttributes<HTMLTextAreaElement> {
  /** Grow with the text instead of showing a resize handle. */
  autoSize?: boolean;
}

/** A multi-line field, drawn like Input (styles/inputs.css). Name it with a Field or a Label. */
const Textarea = React.forwardRef<HTMLTextAreaElement, TextareaProps>(({ className, autoSize, ...props }, ref) => (
  <textarea ref={ref} data-slot="textarea" data-autosize={autoSize ? "" : undefined} className={cn("xs-input", className)} {...props} />
));
Textarea.displayName = "Textarea";

export { Textarea };
