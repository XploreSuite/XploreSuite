// SPDX-License-Identifier: AGPL-3.0-only
//
// XploreSuite Button: the one button of the web app, the admin console and every settings screen.
// Look: styles/actions.css (.xs-btn), every value a theme token, so each of the five themes draws it
// its own way (rounded, square, pill; lift and press from the motion tokens) without a variant.
//
//   <Button variant="primary">Accept quote</Button>
//   <Button variant="secondary" size="sm" leadingIcon={<IconX />}>Discard</Button>
//   <Button variant="ghost" trailingIcon={<Chevron />} aria-expanded={open}>More</Button>
//   <Button variant="primary" loading>Saving…</Button>          (aria-busy, not clickable, width kept)
//   <Button size="icon" variant="quiet" aria-label="Archive"><IconArchive /></Button>
import * as React from "react";
import { Slot } from "@radix-ui/react-slot";
import { cn } from "@/lib/cn";

export type ButtonSize = "sm" | "md" | "lg" | "xs" | "icon" | "icon-sm" | "icon-lg";

export type ButtonVariant =
  | "primary"
  | "secondary"
  | "ghost"
  | "quiet"
  | "danger"
  | "danger-ghost"
  | "link"
  | "field"
  | "inverse"
  | "inverse-danger"
  // older names, kept so existing screens keep working; each is drawn as the variant it maps to
  | "default"
  | "outline"
  | "destructive"
  | "ghost-danger"
  | "ink"
  | "ink-danger";

const VARIANT: Record<ButtonVariant, string> = {
  primary: "primary",
  default: "primary",
  secondary: "secondary",
  outline: "secondary",
  ghost: "ghost",
  quiet: "quiet",
  danger: "danger",
  destructive: "danger",
  "danger-ghost": "danger-ghost",
  "ghost-danger": "danger-ghost",
  link: "link",
  field: "field",
  inverse: "inverse",
  ink: "inverse",
  "inverse-danger": "inverse-danger",
  "ink-danger": "inverse-danger",
};

const SIZE: Record<ButtonSize, { size: "sm" | "md" | "lg"; iconOnly: boolean }> = {
  xs: { size: "sm", iconOnly: false },
  sm: { size: "sm", iconOnly: false },
  md: { size: "md", iconOnly: false },
  lg: { size: "lg", iconOnly: false },
  icon: { size: "md", iconOnly: true },
  "icon-sm": { size: "sm", iconOnly: true },
  "icon-lg": { size: "lg", iconOnly: true },
};

export interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  /** Render the one child (a link, a Radix trigger) with the button's look instead of a <button>. */
  asChild?: boolean;
  /** Busy: shows a spinner in place of the leading icon, sets aria-busy and ignores clicks. */
  loading?: boolean;
  leadingIcon?: React.ReactNode;
  trailingIcon?: React.ReactNode;
  /** muted: a quiet way out in the muted text colour (quiet variant); danger: a destructive verb among
   *  secondary buttons, red on hover (secondary variant). Same names as IconButton's tone.
   *  ok / warn / bad: an answer's status colour (Accept / Maybe / Decline): the button stays neutral
   *  and is filled in that colour only while it is the chosen one (aria-pressed="true"). */
  tone?: "muted" | "danger" | "ok" | "warn" | "bad";
  /** A row action among detail rows (an event's "Add a note…"): full width, start-aligned, no
   *  inline padding so its icon sits in the rows' icon column, regular weight, no hover fill.
   *  With variant="quiet" tone="muted" it reads like a field's placeholder until hovered. */
  row?: boolean;
}

/** The data attributes that give an element the button look (for Radix parts and links). */
export function buttonAttrs(variant: ButtonVariant = "primary", size: ButtonSize = "md") {
  const s = SIZE[size];
  return {
    "data-variant": VARIANT[variant],
    "data-size": s.size,
    ...(s.iconOnly ? { "data-icon-only": "" } : {}),
  } as const;
}

/** Class for something that is not a Button but must look like one; pair it with buttonAttrs(). */
export function buttonClasses(_variant: ButtonVariant = "primary", _size: ButtonSize = "md", className?: string): string {
  return cn("xs-btn", className);
}

const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  (
    { className, variant = "primary", size = "md", tone, row, asChild = false, loading = false, leadingIcon, trailingIcon, children, disabled, onClick, type, ...props },
    ref,
  ) => {
    const attrs = buttonAttrs(variant, size);
    const common = {
      "data-slot": "button",
      ...attrs,
      ...(tone ? { "data-tone": tone } : {}),
      ...(row ? { "data-row": "" } : {}),
      ...(loading ? { "data-loading": "", "aria-busy": true } : {}),
      className: cn("xs-btn", className),
    };
    if (asChild) {
      return (
        <Slot ref={ref} {...common} {...props}>
          {children}
        </Slot>
      );
    }
    return (
      <button
        ref={ref}
        type={type}
        disabled={disabled}
        aria-disabled={loading || undefined}
        onClick={loading ? (e) => e.preventDefault() : onClick}
        {...common}
        {...props}
      >
        {loading ? <span className="xs-btn-spinner" aria-hidden="true" /> : leadingIcon}
        {children}
        {trailingIcon}
      </button>
    );
  },
);
Button.displayName = "Button";

/** For screens that still draw their own buttons (retheme backlog, tests/check-ui-library.py); the
 * library button carries its own 44px hit area (styles/actions.css). */
export const TOUCH_HIT_AREA =
  "relative large-targets:after:absolute large-targets:after:top-1/2 large-targets:after:left-1/2 " +
  "large-targets:after:size-full large-targets:after:min-h-11 large-targets:after:min-w-11 " +
  "large-targets:after:-translate-x-1/2 large-targets:after:-translate-y-1/2";

export { Button };
