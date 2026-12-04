// SPDX-License-Identifier: AGPL-3.0-only
import * as React from "react";
import { Button, type ButtonProps } from "@/components/ui/button";
import { cn } from "@/lib/cn";

export interface IconButtonProps extends Omit<ButtonProps, "aria-label"> {
  /** What the button does. Becomes the accessible name and the tooltip. */
  label: string;
  children: React.ReactNode;
  /** A toggle (Bold, Italic, a view switch): sets aria-pressed and draws the on state. */
  pressed?: boolean;
  /** The surface it sits on, for its hover and focus colours: the top bar or the app rail. */
  surface?: "top" | "rail";
  /** muted: a quieter icon (list headers); danger: turns red on hover (remove, delete). */
  tone?: "muted" | "danger";
}

const SIZE = { "icon-sm": "sm", sm: "sm", xs: "sm", icon: "md", md: "md", "icon-lg": "lg", lg: "lg" } as const;

/**
 * An icon-only button, always named (styles/actions.css .xs-icon-btn: the mock's .ib, a transparent
 * square in the surrounding text colour, hover tint, the theme's press). `title` defaults to the label;
 * pass `title=""` where a Tooltip already shows. With variant primary / secondary / danger it is a
 * square Button of that variant instead.
 */
const IconButton = React.forwardRef<HTMLButtonElement, IconButtonProps>(
  ({ label, variant = "ghost", size = "icon-sm", type = "button", title, pressed, surface, tone, className, children, ...props }, ref) => {
    const plain = variant === "ghost" || variant === "quiet" || variant === "ghost-danger" || variant === "danger-ghost";
    if (!plain) {
      const sq = size === "icon-sm" || size === "sm" || size === "xs" ? "icon-sm" : size === "icon-lg" || size === "lg" ? "icon-lg" : "icon";
      return (
        <Button ref={ref} type={type} variant={variant} size={sq} aria-label={label} title={title ?? label} aria-pressed={pressed} className={className} {...props}>
          {children}
        </Button>
      );
    }
    return (
      <button
        ref={ref}
        type={type}
        data-slot="icon-button"
        data-size={SIZE[size]}
        data-surface={surface}
        data-tone={tone ?? (variant === "ghost-danger" || variant === "danger-ghost" ? "danger" : undefined)}
        aria-label={label}
        aria-pressed={pressed}
        title={title ?? label}
        className={cn("xs-icon-btn", className)}
        {...(props as React.ButtonHTMLAttributes<HTMLButtonElement>)}
      >
        {children}
      </button>
    );
  },
);
IconButton.displayName = "IconButton";

export { IconButton };
