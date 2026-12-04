// SPDX-License-Identifier: AGPL-3.0-only
"use client";

// A value a click copies (styles/conversation.css .xs-copy): a booking reference, an order or tracking
// number, a sign-in code. Monospace value, an optional muted label in front, a copy glyph that turns
// into a tick in the ok colour while `copied`. The caller copies and announces (toast); the button's
// name says what is copied.
//
//   <CopyChip value="QX7K2M" label="Booking reference" aria-label="Copy booking reference QX7K2M" onClick={copy} copied={done} />
import * as React from "react";
import { Check, Copy } from "@/components/icons";
import { cn } from "@/lib/cn";

export interface CopyChipProps extends Omit<React.ButtonHTMLAttributes<HTMLButtonElement>, "children"> {
  value: string;
  label?: React.ReactNode;
  /** Just copied: the tick shows. */
  copied?: boolean;
  /** sm (default) in text; md as tall as the buttons of an action row. */
  size?: "sm" | "md";
  /**
   * Read out (a polite live region beside the button) while `copied`, so the tick is not the only sign:
   * "Booking reference copied". Leave it out when the caller already announces the copy (a toast).
   */
  copiedLabel?: string;
}

const CopyChip = React.forwardRef<HTMLButtonElement, CopyChipProps>(({ value, label, copied, size = "sm", copiedLabel, className, type = "button", ...props }, ref) => {
  const Icon = copied ? Check : Copy;
  return (
    <>
    <button
      ref={ref}
      type={type}
      data-slot="copy-chip"
      data-copied={copied ? "" : undefined}
      data-size={size === "md" ? "md" : undefined}
      className={cn("xs-copy", className)}
      {...props}
    >
      <Icon className="xs-ic" aria-hidden="true" />
      {label != null ? <span className="xs-copy-label">{label}</span> : null}
      {/* Digit groups keep their order in a right-to-left UI. */}
      <bdi dir="ltr" className="xs-copy-value">
        {value}
      </bdi>
    </button>
    {copiedLabel !== undefined ? (
      <span className="xs-sr" role="status" aria-live="polite">
        {copied ? copiedLabel : ""}
      </span>
    ) : null}
    </>
  );
});
CopyChip.displayName = "CopyChip";

export { CopyChip };
