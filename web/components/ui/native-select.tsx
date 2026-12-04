// SPDX-License-Identifier: AGPL-3.0-only
//
// NativeSelect: the browser's own <select> drawn as the library's field (styles/inputs.css
// .xs-select-native > select.xs-input, a chevron at the end). For long, nested lists where the
// platform picker is the better control (a folder list with optgroups, a phone's wheel) and for
// forms that read the value from the DOM. For a styled list use ./select.
//
//   <NativeSelect aria-label="Search in" value={v} onChange={(e) => setV(e.target.value)} size="sm">
//     <option value="">All folders</option>
//   </NativeSelect>
"use client";

import * as React from "react";
import { ChevronDown } from "@/components/icons";
import { useFieldControl } from "@/components/ui/field";
import { cn } from "@/lib/cn";

export interface NativeSelectProps extends Omit<React.SelectHTMLAttributes<HTMLSelectElement>, "size"> {
  size?: "sm" | "md" | "lg";
  /** Classes for the wrapper (layout: width, margin). */
  wrapperClassName?: string;
}

export const NativeSelect = React.forwardRef<HTMLSelectElement, NativeSelectProps>(function NativeSelect(
  { size, className, wrapperClassName, children, ...props },
  ref,
) {
  // Inside a Field: the field's label, hint and error belong to this select.
  const field = useFieldControl();
  return (
    <span className={cn("xs-select-native", wrapperClassName)} data-slot="native-select">
      <select ref={ref} data-size={size} className={cn("xs-input", className)} {...field} {...props}>
        {children}
      </select>
      <ChevronDown className="xs-ic" aria-hidden="true" />
    </span>
  );
});
