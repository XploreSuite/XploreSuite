// SPDX-License-Identifier: AGPL-3.0-only
"use client";
// Parts of the app rail that a host rail composes itself (styles/shell.css .xs-app, styles/mail-shell.css
// .xs-rail-quota / .xs-rail-acct): an item that is a button rather than a link (an added app, Search,
// Add app), the storage ring, and an account's avatar button. AppRail stays the data-driven rail;
// these are for rails whose items carry their own behaviour (inline apps, menus, prefetching links).
import * as React from "react";
import { Check as IconCheck } from "@/components/icons";
import { cn } from "@/lib/cn";
import { CircularProgress } from "./progress";

export interface RailItemButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  /** The open app (aria-current="page"). */
  current?: boolean;
  /** Colour family for colour-tile themes (app-icons.tsx APP_FAMILY). */
  family?: string;
}

/** A rail item that runs something instead of navigating (.xs-app as a button). Children: an
 *  `.xs-app-ic` with the glyph (and any `.xs-app-badge`) and an `.xs-app-lbl`. */
export const RailItemButton = React.forwardRef<HTMLButtonElement, RailItemButtonProps>(function RailItemButton(
  { current, family, className, type = "button", ...rest },
  ref,
) {
  return (
    <button
      ref={ref}
      type={type}
      className={cn("xs-app", className)}
      data-family={family}
      aria-current={current ? "page" : undefined}
      {...rest}
    />
  );
});

export interface RailQuotaProps extends Omit<React.ButtonHTMLAttributes<HTMLButtonElement>, "aria-label"> {
  /** 0..100 of the storage used. */
  percent: number;
  /** ok under the warning level, warn near it, bad when full. */
  level: "ok" | "warn" | "bad";
  /** What the button is ("Storage", "Storage nearly full"): read before the percentage shown, which
   *  completes its name ("Storage 82%"). */
  label: string;
  /** The details card is open. */
  expanded?: boolean;
}

/** The storage ring on the rail: a 32px button with the used share as a ring and a number. */
export const RailQuota = React.forwardRef<HTMLButtonElement, RailQuotaProps>(function RailQuota(
  { percent, level, label, expanded, className, type = "button", ...rest },
  ref,
) {
  const shown = `${Math.round(percent)}%`;
  return (
    // Its name is the label and then the number shown, "Storage 82%": a name of the label alone left the
    // visible "82%" out of it (WCAG 2.5.3, label in name; axe label-content-name-mismatch).
    <button ref={ref} type={type} className={cn("xs-rail-quota", className)} aria-label={`${label} ${shown}`} aria-expanded={expanded} {...rest}>
      <CircularProgress value={percent} label={label} size={28} tone={level} aria-hidden="true" />
      <span className="xs-rail-quota-pct" aria-hidden="true">{shown}</span>
    </button>
  );
});

export interface RailAccountProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  /** The signed-in account in use: a ring and a check mark. */
  current?: boolean;
  /** The "add an account" button: a dashed circle around a plus. */
  add?: boolean;
  /** The account's name: the button's name. */
  name?: string;
  /** The initials its avatar shows, when it shows them: added to the name ("Anjali Nair, AN"; not in brackets, which label-in-name checks drop) so the
   *  visible text is part of it (WCAG 2.5.3, label in name: "click AN" works for voice control). */
  initials?: string;
}

/** One account on the rail: its avatar in a round button (or the dashed Add account circle). */
export const RailAccount = React.forwardRef<HTMLButtonElement, RailAccountProps>(function RailAccount(
  { current, add, name, initials, className, type = "button", children, ...rest },
  ref,
) {
  return (
    <button
      ref={ref}
      type={type}
      className={cn("xs-rail-acct", className)}
      aria-label={name ? (initials ? `${name}, ${initials}` : name) : undefined}
      aria-current={current ? "true" : undefined}
      data-add={add ? "" : undefined}
      {...rest}
    >
      {children}
      {current ? (
        <span className="xs-rail-acct-check" aria-hidden="true">
          <IconCheck className="xs-ic" />
        </span>
      ) : null}
    </button>
  );
});
