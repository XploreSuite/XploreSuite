// SPDX-License-Identifier: AGPL-3.0-only
import { cn } from "@/lib/cn";

export interface SpinnerProps {
  /** sm 16px (in a button or a row), md 24px (a pane), lg 32px (a viewer). Default md. */
  size?: "sm" | "md" | "lg";
  /** Read out instead of being silent, e.g. "Loading messages". */
  label?: string;
  /** muted (default), primary, or current: the surrounding text colour (inside a button). */
  tone?: "muted" | "primary" | "current";
  className?: string;
}

/**
 * The busy spinner (styles/data.css .xs-spinner): a faint track and a turning arc in the theme's stroke.
 * Under reduced motion it stands still (the arc still reads as "busy"); pair it with a label.
 */
export function Spinner({ size = "md", label, tone, className }: SpinnerProps) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      data-slot="spinner"
      data-size={size}
      data-tone={tone && tone !== "muted" ? tone : undefined}
      className={cn("xs-spinner", className)}
      role={label ? "status" : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
    >
      <circle className="xs-spinner-track" cx="12" cy="12" r="9" strokeWidth="2.5" />
      <path className="xs-spinner-arc" d="M21 12a9 9 0 0 0-9-9" strokeWidth="2.5" />
    </svg>
  );
}

/** A whole pane that is loading: one centred md spinner. */
export function PaneSpinner({ label, className }: { label?: string; className?: string }) {
  return (
    <div data-slot="pane-spinner" className={cn("xs-pane-spinner", className)}>
      <Spinner size="md" label={label} />
    </div>
  );
}
