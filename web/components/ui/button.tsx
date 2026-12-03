import * as React from "react";
import { Slot } from "@radix-ui/react-slot";
import { cn } from "@/lib/cn";
import { CONTROL_TRANSITION, FOCUS_RING } from "@/components/ui/control-styles";

export type ButtonSize = "xs" | "sm" | "md" | "lg" | "icon" | "icon-sm" | "icon-lg";

// XploreSuite: one Button for the web app and the admin console, so the union of the
// variants both use. `primary` is another name for `default`.
export type ButtonVariant =
  | "default"
  | "primary"
  | "secondary"
  | "outline"
  | "ghost"
  | "destructive"
  | "link"
  | "ghost-danger"
  | "field"
  | "ink"
  | "ink-danger";

export interface ButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  /** XploreSuite: render the one child (a link, a Radix trigger) with the button's look instead of a <button>. */
  asChild?: boolean;
}

// An icon without a size class of its own gets the size R1 gives it. The
// :where() keeps the rule at the specificity of a bare `svg`, so a `w-5` on
// the icon still wins.
const SIZES: Record<ButtonSize, string> = {
  xs: "h-8 px-2.5 text-sm [:where(&)_svg]:size-4",
  sm: "h-9 px-3 text-sm",
  md: "h-10 px-4 py-2",
  lg: "h-11 px-8",
  icon: "h-10 w-10",
  "icon-sm": "h-8 w-8 [:where(&)_svg]:size-4",
  "icon-lg": "h-11 w-11 [:where(&)_svg]:size-5",
};

// XploreSuite: every colour is a theme token. The shape comes from --xs-r-btn (rounded,
// pill or square per theme, data-xs-buttons), the weight from --xs-btn-weight.
const PRIMARY = "bg-(--xs-c-primary) text-(--xs-c-on-primary) hover:bg-(--xs-c-primary-hover)";
const VARIANTS: Record<ButtonVariant, string> = {
  default: PRIMARY,
  primary: PRIMARY,
  secondary: "bg-(--xs-c-sec-bg) text-(--xs-c-sec-text) hover:bg-(--xs-c-hover)",
  outline: "border border-(--xs-c-ctrl) bg-(--xs-c-surface) text-(--xs-c-text) hover:bg-(--xs-c-hover)",
  ghost: "text-(--xs-c-text) hover:bg-(--xs-c-hover)",
  destructive: "bg-(--xs-c-bad-fg) text-(--xs-c-surface) hover:opacity-90",
  link: "h-auto px-0 text-(--xs-c-link) underline-offset-4 hover:underline",
  "ghost-danger": "text-(--xs-c-muted) hover:bg-(--xs-c-bad-bg) hover:text-(--xs-c-bad-fg)",
  // Looks like a field (a date or a choice that opens a picker): left-aligned, normal weight.
  field:
    "justify-between rounded-(--xs-r-input) border border-(--xs-c-ctrl) bg-(--xs-c-input-bg) text-(--xs-c-text) font-normal " +
    "hover:border-(--xs-c-muted) data-[state=open]:border-(--xs-c-focus) aria-invalid:border-(--xs-c-bad-fg)",
  // On the inverse surface (the top bar colours, e.g. a floating action bar).
  ink: "text-(--xs-c-top-fg) hover:bg-(--xs-c-top-hover)",
  "ink-danger": "text-(--xs-c-top-fg) hover:bg-(--xs-c-bad-bg) hover:text-(--xs-c-bad-fg)",
};

const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant = "default", size = "md", asChild = false, ...props }, ref) => {
    const Comp = asChild ? Slot : "button";
    return (
      <Comp
        data-slot="button"
        data-variant={variant}
        className={cn(
          "inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-(--xs-r-btn) [font-weight:var(--xs-btn-weight)]",
          CONTROL_TRANSITION,
          TOUCH_HIT_AREA,
          FOCUS_RING,
          "disabled:pointer-events-none disabled:opacity-50 aria-disabled:pointer-events-none aria-disabled:opacity-50",
          "[:where(&)_svg]:shrink-0",
          SIZES[size],
          VARIANTS[variant],
          className
        )}
        ref={ref}
        {...props}
      />
    );
  }
);
Button.displayName = "Button";

// On a touch screen, and with a mouse when Settings > Accessibility > Large
// targets is On, every button can be hit within 44x44 px, whatever size it
// is drawn at: a transparent ::after, centred on the button, at least that
// big. `relative` gives it something to centre on; a className with another
// position (absolute, fixed, sticky) replaces it through tailwind-merge and
// still holds the ::after. The large-targets variant is defined in
// app/theme-inline.css (and as plain pointer: coarse in the plugin kit).
export const TOUCH_HIT_AREA =
  "relative large-targets:after:absolute large-targets:after:top-1/2 large-targets:after:left-1/2 " +
  "large-targets:after:size-full large-targets:after:min-h-11 large-targets:after:min-w-11 " +
  "large-targets:after:-translate-x-1/2 large-targets:after:-translate-y-1/2";

/** XploreSuite: the button classes for something that is not a Button (a Radix action, a day cell). */
export function buttonClasses(variant: ButtonVariant = "default", size: ButtonSize = "md", className?: string): string {
  return cn(
    "inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-(--xs-r-btn) [font-weight:var(--xs-btn-weight)]",
    CONTROL_TRANSITION,
    FOCUS_RING,
    "disabled:pointer-events-none disabled:opacity-50",
    SIZES[size],
    VARIANTS[variant],
    className
  );
}

export { Button };
