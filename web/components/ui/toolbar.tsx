// SPDX-License-Identifier: AGPL-3.0-only
"use client";
//
// The header rows of Mail, Calendar, Contacts, Files and Settings: small icon buttons, muted until
// hovered, one "on" look for a toggle that is on or a panel that is open, and one search field.
// Look: styles/navigation.css (.xs-tbar-btn, .xs-tbar-on, .xs-tbar-search), the theme's small control
// height (--xs-ui-btn-h-sm), selection colours (--xs-c-sel / --xs-c-on). The office editors' toolbar
// (role="toolbar", roving focus, toggles, dropdowns) is ./office-toolbar.
import * as React from "react";
import { Search, X } from "@/components/icons";
import { cn } from "@/lib/cn";
import { useMediaQuery } from "@/hooks/use-media-query";
import { Input } from "@/components/ui/input";
import { IconButton, type IconButtonProps } from "@/components/ui/icon-button";

/** A toggle, panel or menu that is on: add to any button's className (styles/navigation.css .xs-tbar-on). */
export const TOOLBAR_ACTIVE = "xs-tbar-on";

export interface ToolbarButtonProps extends IconButtonProps {
  /** The toggle is on, or its panel or menu is open. */
  active?: boolean;
}

/** An icon button in a header row: muted until hovered, the selection colours while active. */
export const ToolbarButton = React.forwardRef<HTMLButtonElement, ToolbarButtonProps>(
  ({ active, className, ...props }, ref) => (
    <IconButton
      ref={ref}
      data-active={active || undefined}
      className={cn("xs-tbar-btn", active && TOOLBAR_ACTIVE, className)}
      {...props}
    />
  ),
);
ToolbarButton.displayName = "ToolbarButton";

/** A small button inside the search field, after the text (the filter toggle). */
export const ToolbarSearchAction = React.forwardRef<HTMLButtonElement, React.ButtonHTMLAttributes<HTMLButtonElement> & { active?: boolean }>(
  ({ active, className, type = "button", ...props }, ref) => (
    <button
      ref={ref}
      type={type}
      data-active={active || undefined}
      className={cn("xs-tbar-search-act", active && TOOLBAR_ACTIVE, className)}
      {...props}
    />
  ),
);
ToolbarSearchAction.displayName = "ToolbarSearchAction";

export interface ToolbarSearchProps extends Omit<React.InputHTMLAttributes<HTMLInputElement>, "value" | "size"> {
  value: string;
  /** Empties the field. The clear button shows while there is text. */
  onClear?: () => void;
  /** The clear button's name; needed with onClear. */
  clearLabel?: string;
  /** Keep the clear button when the field is empty (it closes a phone's search row). */
  alwaysShowClear?: boolean;
  /** The key that focuses the field from anywhere, shown as a key cap while empty. */
  shortcut?: string;
  /** Controls after the clear button. */
  trailing?: React.ReactNode;
  /** For the wrapper, which sets the width. */
  className?: string;
  inputClassName?: string;
}

/** The search field in a header row. */
export const ToolbarSearch = React.forwardRef<HTMLInputElement, ToolbarSearchProps>(
  ({ value, onClear, clearLabel, alwaysShowClear, shortcut, trailing, className, inputClassName, type = "search", ...props }, ref) => {
    // A key cap only where there is a keyboard to press it on (R8).
    const touch = useMediaQuery("(pointer: coarse)");
    const showKey = !!shortcut && !value && !touch;
    const showClear = !!onClear && (!!value || !!alwaysShowClear);
    const endItems = (showKey || showClear ? 1 : 0) + (trailing ? 1 : 0);
    return (
      <div className={cn("xs-tbar-search", className)} data-end={endItems}>
        <Search className="xs-ic xs-tbar-search-ic" aria-hidden="true" />
        {/* type="search" keeps password managers out (Bitwarden skips search fields). */}
        <Input
          ref={ref}
          type={type}
          value={value}
          size="sm"
          aria-keyshortcuts={shortcut && !touch ? shortcut : undefined}
          className={inputClassName}
          {...props}
        />
        {endItems > 0 && (
          <div className="xs-tbar-search-end">
            {showKey && (
              <kbd aria-hidden="true" className="xs-kbd">
                {shortcut}
              </kbd>
            )}
            {showClear && (
              <button
                type="button"
                onClick={onClear}
                className="xs-tbar-search-act"
                aria-label={clearLabel}
                title={clearLabel}
                data-testid="search-clear"
              >
                <X className="xs-ic" aria-hidden="true" />
              </button>
            )}
            {trailing}
          </div>
        )}
      </div>
    );
  },
);
ToolbarSearch.displayName = "ToolbarSearch";
