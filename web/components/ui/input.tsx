import * as React from "react";
import { cn } from "@/lib/cn";
import { FIELD_SURFACE } from "@/components/ui/control-styles";

export interface InputProps
  extends React.InputHTMLAttributes<HTMLInputElement> {}

// XploreSuite: drawn with the field tokens (control-styles FIELD_SURFACE): input background,
// control border, the theme's input radius, focus and invalid colours.
const Input = React.forwardRef<HTMLInputElement, InputProps>(
  ({ className, type, ...props }, ref) => {
    return (
      <input
        type={type}
        data-slot="input"
        className={cn(
          "flex h-10 w-full px-3 py-2 text-sm",
          FIELD_SURFACE,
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
