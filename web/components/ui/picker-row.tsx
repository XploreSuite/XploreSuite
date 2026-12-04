// SPDX-License-Identifier: AGPL-3.0-only
import * as React from "react";
import { Check, ChevronRight, Minus } from "@/components/icons";
import { cn } from "@/lib/cn";

export interface PickerRowProps extends Omit<React.ButtonHTMLAttributes<HTMLButtonElement>, "children"> {
  /** The leading mark: an icon (className "xs-ic") or a SwatchDot. */
  icon?: React.ReactNode;
  /** The row's label (one line, cut with an ellipsis). */
  children: React.ReactNode;
  /** A second, muted line under the label (why it is disabled). */
  hint?: React.ReactNode;
  /** A mark at the row's end: a tick (on) or a dash (on for some of the selection). */
  mark?: "check" | "mixed" | null;
  /** Leads on to more choices: a chevron at the end. */
  chevron?: boolean;
  /** Destroys or blocks: red icon, red under the pointer (the menu's danger row). */
  danger?: boolean;
  /** touch: the phone panel's 44px row. */
  size?: "md" | "touch";
  /** Nesting level (a subfolder): indented by the level. */
  depth?: number;
  /** A quieter row (an action next to the choices, "New tag"). */
  muted?: boolean;
}

/**
 * One row of a picker or menu panel (styles/overlays.css .xs-menu-item, with styles/pickers.css
 * .xs-pick-row): a leading icon or colour dot, the label (data-menu-label, for type-ahead), an optional
 * hint, and a tick, dash or chevron at the end. A menuitem by default; pass role="menuitemcheckbox"
 * with aria-checked for a choice that toggles.
 */
const PickerRow = React.forwardRef<HTMLButtonElement, PickerRowProps>(function PickerRow(
  { icon, children, hint, mark, chevron, danger, size = "md", depth = 0, muted, disabled, type = "button", role = "menuitem", className, style, ...props },
  ref,
) {
  return (
    <button
      ref={ref}
      type={type}
      role={role}
      disabled={disabled}
      data-slot="picker-row"
      data-size={size === "touch" ? "touch" : undefined}
      data-depth={depth > 0 ? "" : undefined}
      data-muted={muted ? "" : undefined}
      data-variant={danger && !disabled ? "danger" : undefined}
      className={cn("xs-menu-item xs-pick-row", className)}
      style={depth > 0 ? ({ "--xs-depth": depth, ...style } as React.CSSProperties) : style}
      {...props}
    >
      {icon}
      <span className="xs-menu-text">
        <span className="xs-pick-label" data-menu-label="">{children}</span>
        {hint ? <span className="xs-menu-hint">{hint}</span> : null}
      </span>
      {mark ? (
        <span className="xs-pick-mark" data-kind={mark} aria-hidden="true">
          {mark === "check" ? <Check /> : <Minus />}
        </span>
      ) : null}
      {chevron ? <ChevronRight className="xs-menu-chev" aria-hidden="true" /> : null}
    </button>
  );
});

export interface PickerStaticRowProps extends React.HTMLAttributes<HTMLDivElement> {
  icon?: React.ReactNode;
  children: React.ReactNode;
  size?: "md" | "touch";
  depth?: number;
}

/** A row in a picker's list that is not a choice (a folder that only holds the choices under it): muted. */
function PickerStaticRow({ icon, children, size = "md", depth = 0, className, style, ...props }: PickerStaticRowProps) {
  return (
    <div
      data-slot="picker-static-row"
      data-size={size === "touch" ? "touch" : undefined}
      data-depth={depth > 0 ? "" : undefined}
      className={cn("xs-pick-static", className)}
      style={depth > 0 ? ({ "--xs-depth": depth, ...style } as React.CSSProperties) : style}
      {...props}
    >
      {icon}
      <span className="xs-pick-label">{children}</span>
    </div>
  );
}

export { PickerRow, PickerStaticRow };
