// SPDX-License-Identifier: AGPL-3.0-only
"use client";

import * as React from "react";
import { cn } from "@/lib/cn";

export interface OtpFieldProps
  extends Omit<React.InputHTMLAttributes<HTMLInputElement>, "value" | "defaultValue" | "onChange" | "maxLength" | "type" | "size"> {
  /** How many digits (6 by default). */
  length?: number;
  value?: string;
  defaultValue?: string;
  /** Called with the digits typed so far ("", "4", "4821" ...). */
  onValueChange?: (value: string) => void;
  /** Called once all the digits are in. */
  onComplete?: (value: string) => void;
  /** Draw a gap after this many digits (3 for "482 913"). */
  groupAfter?: number;
  /** Letters too (a backup code); digits only by default. */
  alphanumeric?: boolean;
}

/**
 * A verification code drawn as one box per digit (styles/inputs.css .xs-otp), built on ONE real
 * input under the boxes: it has one accessible name (from a Field, Label or aria-label),
 * autocomplete="one-time-code" so the phone offers the code from a message, inputmode numeric,
 * and paste, typing (each digit moves to the next box) and Backspace (back one box) behave as
 * in any field. The box at the caret is drawn focused.
 */
export const OtpField = React.forwardRef<HTMLInputElement, OtpFieldProps>(
  (
    {
      length = 6,
      value: valueProp,
      defaultValue,
      onValueChange,
      onComplete,
      groupAfter,
      alphanumeric = false,
      disabled,
      className,
      onFocus,
      onBlur,
      onKeyDown,
      onSelect,
      ...props
    },
    forwardedRef,
  ) => {
    const inputRef = React.useRef<HTMLInputElement>(null);
    React.useImperativeHandle(forwardedRef, () => inputRef.current as HTMLInputElement);
    const clean = React.useCallback(
      (text: string) => (alphanumeric ? text.replace(/[^0-9a-z]/gi, "").toUpperCase() : text.replace(/\D/g, "")).slice(0, length),
      [alphanumeric, length],
    );
    const [inner, setInner] = React.useState(() => clean(defaultValue ?? ""));
    const controlled = valueProp !== undefined;
    const value = clean(controlled ? valueProp : inner);
    const [focused, setFocused] = React.useState(false);
    const invalid = props["aria-invalid"] === true || props["aria-invalid"] === "true";

    // The caret always sits after the last digit: a box is filled in order, so the drawn focus
    // and the real caret never disagree.
    const pinCaret = () => {
      const el = inputRef.current;
      if (!el) return;
      const end = el.value.length;
      if (el.selectionStart !== end || el.selectionEnd !== end) el.setSelectionRange(end, end);
    };

    const active = Math.min(value.length, length - 1);
    const boxes = Array.from({ length }, (_, i) => value[i] ?? "");

    return (
      <div
        className={cn("xs-otp", className)}
        data-slot="otp-field"
        data-invalid={invalid ? "" : undefined}
        data-disabled={disabled ? "" : undefined}
        onMouseDown={(e) => {
          // A click on any box puts the caret after the last digit.
          if (e.target !== inputRef.current) {
            e.preventDefault();
            inputRef.current?.focus();
          }
        }}
      >
        <input
          ref={inputRef}
          type="text"
          inputMode={alphanumeric ? "text" : "numeric"}
          autoComplete="one-time-code"
          autoCapitalize="characters"
          autoCorrect="off"
          spellCheck={false}
          pattern={alphanumeric ? undefined : "[0-9]*"}
          disabled={disabled}
          {...props}
          value={value}
          onChange={(e) => {
            const next = clean(e.target.value);
            if (!controlled) setInner(next);
            onValueChange?.(next);
            if (next.length === length && value.length !== length) onComplete?.(next);
          }}
          onFocus={(e) => {
            setFocused(true);
            pinCaret();
            onFocus?.(e);
          }}
          onBlur={(e) => {
            setFocused(false);
            onBlur?.(e);
          }}
          onSelect={(e) => {
            pinCaret();
            onSelect?.(e);
          }}
          onKeyDown={(e) => {
            onKeyDown?.(e);
            // Left / Right / Home would move the caret into the middle; the boxes fill in order.
            if (["ArrowLeft", "ArrowRight", "Home", "End"].includes(e.key)) e.preventDefault();
          }}
        />
        {boxes.map((digit, i) => (
          <React.Fragment key={i}>
            {groupAfter && i === groupAfter && i < length ? <span className="xs-otp-sep" aria-hidden="true" /> : null}
            <span className="xs-otp-box" aria-hidden="true" data-filled={digit ? "" : undefined} data-active={focused && i === active ? "" : undefined}>
              {digit}
            </span>
          </React.Fragment>
        ))}
      </div>
    );
  },
);
OtpField.displayName = "OtpField";
