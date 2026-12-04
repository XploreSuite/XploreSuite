// SPDX-License-Identifier: AGPL-3.0-only
"use client";
//
// ButtonGroup (spaced or attached buttons), SplitButton (main action + an arrow that opens a menu) and
// MenuButton (a "More ▾" button that opens a menu). Look: styles/actions.css. The menus are the
// library's DropdownMenu, so keyboard, focus return and ARIA (aria-haspopup, aria-expanded) come from it.
import * as React from "react";
import { Button, type ButtonProps } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { cn } from "@/lib/cn";

export function ChevronDownIcon(props: React.SVGProps<SVGSVGElement>) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" {...props} className={cn("xs-ic xs-chev", props.className)}>
      <path d="M6 9l6 6 6-6" />
    </svg>
  );
}

export interface ButtonGroupProps extends React.HTMLAttributes<HTMLDivElement> {
  /** One shared outline with joined edges (a segmented set of actions). */
  attached?: boolean;
  align?: "start" | "end";
  /** Names the group for screen readers (role="group"). */
  label?: string;
}

export function ButtonGroup({ attached, align, label, className, ...props }: ButtonGroupProps) {
  return (
    <div
      role="group"
      aria-label={label}
      data-attached={attached ? "" : undefined}
      data-align={align}
      className={cn("xs-btn-group", className)}
      {...props}
    />
  );
}

export interface MenuButtonProps extends Omit<ButtonProps, "children"> {
  label: React.ReactNode;
  /** The menu's items (DropdownMenuItem ...). */
  children: React.ReactNode;
  align?: "start" | "end";
}

/** "More ▾": a ghost (by default) button whose chevron turns while its menu is open. */
export function MenuButton({ label, children, align = "start", variant = "ghost", ...props }: MenuButtonProps) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant={variant} trailingIcon={<ChevronDownIcon />} {...props}>
          {label}
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align={align}>{children}</DropdownMenuContent>
    </DropdownMenu>
  );
}

export interface SplitButtonProps extends Omit<ButtonProps, "children"> {
  label: React.ReactNode;
  /** Accessible name of the arrow, e.g. "More send options". */
  menuLabel: string;
  children: React.ReactNode;
}

/** The main action and, joined to it, an arrow that opens related actions. */
export function SplitButton({ label, menuLabel, children, variant = "primary", size, className, disabled, ...props }: SplitButtonProps) {
  return (
    <div className={cn("xs-split", className)}>
      <Button variant={variant} size={size} disabled={disabled} {...props}>
        {label}
      </Button>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant={variant} size={size} data-part="arrow" aria-label={menuLabel} disabled={disabled}>
            <ChevronDownIcon />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">{children}</DropdownMenuContent>
      </DropdownMenu>
    </div>
  );
}
