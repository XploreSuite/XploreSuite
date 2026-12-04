// SPDX-License-Identifier: AGPL-3.0-only
"use client";

import * as React from "react";
import { useTranslations } from "next-intl";
import { Search, X } from "@/components/icons";
import { IconButton } from "@/components/ui/icon-button";
import { cn } from "@/lib/cn";

export interface SearchFieldProps
  extends Omit<React.InputHTMLAttributes<HTMLInputElement>, "type" | "value" | "defaultValue" | "onChange" | "size"> {
  value?: string;
  defaultValue?: string;
  /** Called with the new text on every keystroke, on clear ("") and on Escape (""). */
  onValueChange?: (value: string) => void;
  onChange?: React.ChangeEventHandler<HTMLInputElement>;
  /** Called after the text was cleared (the button or Escape), e.g. to reset a list. */
  onClear?: () => void;
  /** A keyboard hint drawn at the end while the field is empty, e.g. "/" or "Ctrl K". Decorative. */
  shortcut?: string;
  /** The clear button's name; "Clear search" by default. */
  clearLabel?: string;
  size?: "sm" | "md" | "lg";
  /** Class on the wrapper (layout); className goes on the input. */
  wrapperClassName?: string;
}

/**
 * The list and page search (styles/inputs.css .xs-search): a type="search" field with a
 * magnifier, a clear button once there is text, an optional shortcut hint, Escape clears (a
 * second Escape, on an empty field, goes on to the dialog or pane). Name it with a Field,
 * Label or aria-label; the placeholder is never its only name.
 */
export const SearchField = React.forwardRef<HTMLInputElement, SearchFieldProps>(
  (
    { value: valueProp, defaultValue, onValueChange, onChange, onClear, onKeyDown, shortcut, clearLabel, size, className, wrapperClassName, disabled, ...props },
    forwardedRef,
  ) => {
    const t = useTranslations("xs_inputs");
    const inputRef = React.useRef<HTMLInputElement>(null);
    React.useImperativeHandle(forwardedRef, () => inputRef.current as HTMLInputElement);
    const [inner, setInner] = React.useState(defaultValue ?? "");
    const controlled = valueProp !== undefined;
    const value = controlled ? valueProp : inner;

    const set = (next: string) => {
      if (!controlled) setInner(next);
      onValueChange?.(next);
    };
    const clear = () => {
      set("");
      onClear?.();
    };

    return (
      <div className={cn("xs-search", wrapperClassName)} data-size={size} data-slot="search-field">
        <Search className="xs-ic" aria-hidden="true" />
        <input
          ref={inputRef}
          type="search"
          autoComplete="off"
          spellCheck={false}
          enterKeyHint="search"
          data-size={size}
          {...props}
          disabled={disabled}
          className={cn("xs-input", className)}
          value={value}
          onChange={(e) => {
            onChange?.(e);
            set(e.target.value);
          }}
          onKeyDown={(e) => {
            onKeyDown?.(e);
            if (e.defaultPrevented) return;
            if (e.key === "Escape" && value !== "") {
              // Only this field's Escape: a dialog around it stays open.
              e.preventDefault();
              e.stopPropagation();
              clear();
            }
          }}
        />
        {value !== "" && !disabled ? (
          <IconButton
            label={clearLabel ?? t("clear_search")}
            size="icon-sm"
            // The field keeps focus, so typing goes on after a clear.
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => {
              clear();
              inputRef.current?.focus();
            }}
          >
            <X className="xs-ic" data-size="sm" aria-hidden="true" />
          </IconButton>
        ) : shortcut ? (
          <kbd aria-hidden="true">{shortcut}</kbd>
        ) : null}
      </div>
    );
  },
);
SearchField.displayName = "SearchField";
