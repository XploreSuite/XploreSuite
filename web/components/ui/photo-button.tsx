// SPDX-License-Identifier: AGPL-3.0-only
//
// PhotoButton: a person's avatar that picks a new photo (styles/data.css .xs-photo-btn). On hover
// and keyboard focus a dark veil shows a camera and a short word ("Change"). The button is named
// by `label`; the veil is decorative. The screen keeps its own <input type="file"> and opens it
// from onClick.
//
//   <PhotoButton label="Upload photo" veilLabel="Change" onClick={() => input.current?.click()}>
//     <Avatar name="Anjali Menon" size="xl" />
//   </PhotoButton>
"use client";

import * as React from "react";
import { Camera } from "@/components/icons";
import { cn } from "@/lib/cn";

export interface PhotoButtonProps extends Omit<React.ButtonHTMLAttributes<HTMLButtonElement>, "aria-label"> {
  /** The button's name (and tooltip): what a press does. */
  label: string;
  /** The word on the veil under the camera. */
  veilLabel?: React.ReactNode;
  /** The avatar. */
  children: React.ReactNode;
}

export const PhotoButton = React.forwardRef<HTMLButtonElement, PhotoButtonProps>(function PhotoButton(
  { label, veilLabel, children, className, type = "button", title, ...props },
  ref,
) {
  return (
    <button
      ref={ref}
      type={type}
      aria-label={label}
      title={title ?? label}
      data-slot="photo-button"
      className={cn("xs-photo-btn", className)}
      {...props}
    >
      {children}
      <span className="xs-photo-btn-veil" aria-hidden="true">
        <Camera className="xs-ic" />
        {veilLabel ? <span>{veilLabel}</span> : null}
      </span>
    </button>
  );
});
