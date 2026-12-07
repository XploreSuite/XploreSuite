// SPDX-License-Identifier: AGPL-3.0-only
//
// XploreSuite text input (styles/inputs.css .xs-input): the input background, the theme's control
// border (an underline in Crisp Grid), its radius, the primary focus ring with halo, the error colour
// when aria-invalid. Name it with Field or Label; never with a placeholder alone.
import * as React from "react";
import { cn } from "@/lib/cn";

export interface InputProps extends Omit<React.InputHTMLAttributes<HTMLInputElement>, "size"> {
  /** field: a form field (default). pill: an older name for a search field (use SearchField). */
  variant?: "field" | "pill";
  /** The field height ("sm" | "md" | "lg"); a number is the native size attribute (characters). */
  size?: "sm" | "md" | "lg" | number;
  /** The theme's mono font, for a value read as code (a file-name template, a token). */
  mono?: boolean;
}

const Input = React.forwardRef<HTMLInputElement, InputProps>(({ className, type, variant = "field", size, mono, ...props }, ref) => (
  <input
    ref={ref}
    type={type}
    data-slot="input"
    data-variant={variant}
    data-size={typeof size === "string" ? size : undefined}
    data-mono={mono ? "" : undefined}
    size={typeof size === "number" ? size : undefined}
    className={cn("xs-input", variant === "pill" && "xs-input-search", className)}
    {...props}
  />
));
Input.displayName = "Input";

export { Input };
