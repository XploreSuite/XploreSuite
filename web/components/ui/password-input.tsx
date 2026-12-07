// SPDX-License-Identifier: AGPL-3.0-only
//
// A password field with a show/hide button at its end (styles/inputs.css .xs-input-wrap, trail slot):
// the library Input plus a toggle IconButton that says what it does and is pressed while the text
// shows. Goes in a Field like an Input: the field's id, descriptions and invalid state reach the input.
"use client";

import * as React from "react";
import { Eye, EyeOff } from "@/components/icons";
import { IconButton } from "@/components/ui/icon-button";
import { Input, type InputProps } from "@/components/ui/input";
import { cn } from "@/lib/cn";

export interface PasswordInputProps extends Omit<InputProps, "type" | "variant"> {
  /** The button's name while the text is hidden, e.g. t("show_password"). */
  showLabel: string;
  /** The button's name while the text shows, e.g. t("hide_password"). */
  hideLabel: string;
  /** Classes for the wrapper (width, margins); the input itself keeps the library look. */
  wrapClassName?: string;
}

export const PasswordInput = React.forwardRef<HTMLInputElement, PasswordInputProps>(function PasswordInput(
  { showLabel, hideLabel, wrapClassName, disabled, ...props },
  ref,
) {
  const [shown, setShown] = React.useState(false);
  return (
    <div className={cn("xs-input-wrap", wrapClassName)} data-has-trail="" data-slot="password-input">
      <Input ref={ref} {...props} disabled={disabled} type={shown ? "text" : "password"} />
      <span data-slot="trail">
        <IconButton
          label={shown ? hideLabel : showLabel}
          pressed={shown}
          tone="muted"
          disabled={disabled}
          onClick={() => setShown((s) => !s)}
        >
          {shown ? <EyeOff /> : <Eye />}
        </IconButton>
      </span>
    </div>
  );
});
