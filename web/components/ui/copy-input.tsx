// SPDX-License-Identifier: AGPL-3.0-only
"use client";

// A read-only value with its Copy button at its end (styles/inputs.css .xs-input-wrap, trail slot, as
// PasswordInput): a server name, a user name, an address to paste into another app. The copy action
// reads as part of the field. The caller copies and says when it did (`copied`): the icon becomes a
// tick and `copiedLabel` is read out, so the tick is not the only sign. Goes in a Field like Input;
// Field hands it the id and descriptions for the input.
//
//   <Field label="IMAP server"><CopyInput value={host} copied={done} onCopy={copy} copyLabel="Copy IMAP server" copiedLabel="Copied" /></Field>
import * as React from "react";
import { Check, Copy } from "@/components/icons";
import { cn } from "@/lib/cn";
import { IconButton } from "./icon-button";
import { Input, type InputProps } from "./input";

export interface CopyInputProps extends Omit<InputProps, "value" | "readOnly" | "onCopy"> {
  value: string;
  /** Just copied: the tick shows and copiedLabel is read out. */
  copied: boolean;
  onCopy: () => void;
  /** The button's name: "Copy IMAP server". */
  copyLabel: string;
  /** Read out (role="status") while `copied`: "Copied". */
  copiedLabel: string;
  wrapClassName?: string;
}

export const CopyInput = React.forwardRef<HTMLInputElement, CopyInputProps>(function CopyInput(
  { value, copied, onCopy, copyLabel, copiedLabel, wrapClassName, type = "text", dir = "ltr", ...props },
  ref,
) {
  return (
    <div className={cn("xs-input-wrap", wrapClassName)} data-has-trail="" data-slot="copy-input">
      <Input ref={ref} {...props} type={type} dir={dir} readOnly value={value} />
      <span data-slot="trail">
        <IconButton label={copyLabel} tone="muted" onClick={onCopy}>
          {copied ? <Check aria-hidden="true" /> : <Copy aria-hidden="true" />}
        </IconButton>
      </span>
      <span className="xs-sr" role="status">{copied ? copiedLabel : ""}</span>
    </div>
  );
});
