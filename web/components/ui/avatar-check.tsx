// SPDX-License-Identifier: AGPL-3.0-only
"use client";

import * as React from "react";
import { Check } from "@/components/icons";
import { cn } from "@/lib/cn";

export interface AvatarCheckProps extends Omit<React.ButtonHTMLAttributes<HTMLButtonElement>, "role" | "aria-checked"> {
  checked: boolean;
  /** The control's name ("Select message from Rajesh Pillai"). */
  label?: string;
  /** The avatar (an Avatar or AvatarFace). */
  children: React.ReactNode;
}

/**
 * An avatar that doubles as a selection checkbox (role="checkbox", Space/Enter toggle as a button):
 * a tick over the avatar in the primary colour shows on hover and stays while checked
 * (styles/mail-dialogs.css .xs-avatar-check). The caller stops the row from opening in onClick.
 */
const AvatarCheck = React.forwardRef<HTMLButtonElement, AvatarCheckProps>(function AvatarCheck(
  { checked, label, className, children, type = "button", ...props },
  ref,
) {
  return (
    <button
      ref={ref}
      type={type}
      role="checkbox"
      aria-checked={checked}
      aria-label={label}
      data-slot="avatar-check"
      className={cn("xs-avatar-check", className)}
      {...props}
    >
      {children}
      <span className="xs-avatar-check-mark" aria-hidden="true">
        <Check className="xs-ic" />
      </span>
    </button>
  );
});

export { AvatarCheck };
