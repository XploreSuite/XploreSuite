import * as React from "react";
import { cn } from "@/lib/cn";
import { FIELD_SURFACE } from "@/components/ui/control-styles";

export interface InputProps
  extends React.InputHTMLAttributes<HTMLInputElement> {
  /** field: a form field (default). pill: a search field, drawn with the theme's search tokens. */
  variant?: "field" | "pill";
}

// XploreSuite: drawn with the field tokens (control-styles FIELD_SURFACE): input background,
// control border, the theme's input radius, focus and invalid colours.
const Input = React.forwardRef<HTMLInputElement, InputProps>(
  ({ className, type, variant = "field", ...props }, ref) => {
    return (
      <input
        type={type}
        data-slot="input"
        data-variant={variant}
        className={cn(
          "flex h-10 w-full px-3 py-2 text-sm",
          variant === "field"
            ? FIELD_SURFACE
            : cn(
                "rounded-(--xs-r-search) border border-transparent bg-(--xs-c-search-bg) text-(--xs-c-text) outline-none",
                "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-(--xs-c-focus)",
                "disabled:cursor-not-allowed disabled:opacity-50"
              ),
          "file:border-0 file:bg-transparent file:text-sm file:font-medium",
          "placeholder:text-(--xs-c-muted)",
          className
        )}
        ref={ref}
        {...props}
      />
    );
  }
);
Input.displayName = "Input";

export { Input };
