// SPDX-License-Identifier: AGPL-3.0-only
//
// Closable pane tabs (styles/panes.css .xs-panetabs / .xs-panetab): the strip of open things above a
// pane, like a browser's tabs: an icon, a label cut with an ellipsis, a close button that shows on the
// active and the hovered tab, the focused pane's accent edge and drop markers for drag reordering.
// The strip owns no state: the screen keeps the tabs, the active one, focus movement and drag and drop
// (every div prop passes through), the library draws them.
//
//   <PaneTabStrip aria-label="Open tabs" dropOver={dragging}>
//     <PaneTab selected focused icon={<Mail className="xs-ic" />} label="Inbox" />
//     <PaneTab label="Invoice 2214" closeLabel="Close" onClose={close} drop="after" />
//   </PaneTabStrip>
import * as React from "react";
import { X } from "@/components/icons";
import { cn } from "@/lib/cn";

export interface PaneTabStripProps extends React.HTMLAttributes<HTMLDivElement> {
  /** Something droppable (not a tab) is over the strip: it takes the selection tint. */
  dropOver?: boolean;
}

/** The strip: role tablist, one row that scrolls sideways without a scrollbar. */
const PaneTabStrip = React.forwardRef<HTMLDivElement, PaneTabStripProps>(({ dropOver, className, ...props }, ref) => (
  <div
    ref={ref}
    role="tablist"
    data-slot="pane-tabs"
    data-drop-over={dropOver ? "" : undefined}
    className={cn("xs-panetabs", className)}
    {...props}
  />
));
PaneTabStrip.displayName = "PaneTabStrip";

export interface PaneTabProps extends Omit<React.HTMLAttributes<HTMLDivElement>, "children"> {
  /** The tab's text; also its tooltip, since a narrow tab cuts it. */
  label: string;
  /** A leading icon (an "@/components/icons" glyph with className "xs-ic"). */
  icon?: React.ReactNode;
  /** The tab shown in its pane: aria-selected, the surface fill, tabIndex 0. */
  selected?: boolean;
  /** The selected tab of the pane that has focus: the primary edge on top. */
  focused?: boolean;
  /** A dragged tab would land before or after this one. */
  drop?: "before" | "after" | null;
  /** Adds the close button (named by closeLabel). */
  onClose?: () => void;
  closeLabel?: string;
}

/**
 * One tab (role tab). Clicks and keys are the screen's (onClick, onKeyDown pass through). A closable
 * tab closes with Delete (aria-keyshortcuts says so) or a click on its close mark; the mark is for the
 * mouse only (aria-hidden, not focusable), so the tab holds nothing interactive (the APG tabs pattern).
 */
const PaneTab = React.forwardRef<HTMLDivElement, PaneTabProps>(
  ({ label, icon, selected = false, focused = false, drop, onClose, closeLabel = "Close", className, tabIndex, onKeyDown, ...props }, ref) => {
    const shortcuts = [props["aria-keyshortcuts"], onClose ? "Delete" : undefined].filter(Boolean).join(" ") || undefined;
    return (
      <div
        ref={ref}
        role="tab"
        aria-selected={selected}
        tabIndex={tabIndex ?? (selected ? 0 : -1)}
        data-slot="pane-tab"
        data-focused={selected && focused ? "" : undefined}
        data-drop={drop ?? undefined}
        className={cn("xs-panetab", className)}
        {...props}
        aria-keyshortcuts={shortcuts}
        onKeyDown={(e) => {
          onKeyDown?.(e);
          if (e.defaultPrevented || !onClose || e.target !== e.currentTarget) return;
          if (e.key !== "Delete" || e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
          e.preventDefault();
          onClose();
        }}
      >
        {icon}
        <span className="xs-panetab-label" title={label}>
          {label}
        </span>
        {onClose ? (
          <span
            className="xs-panetab-close"
            aria-hidden="true"
            title={closeLabel}
            data-pane-tab-close=""
            onClick={(e) => {
              e.stopPropagation();
              onClose();
            }}
          >
            <X className="xs-ic" aria-hidden="true" />
          </span>
        ) : null}
      </div>
    );
  },
);
PaneTab.displayName = "PaneTab";

/** Where a dragged tab or item would open: absolutely placed by the screen over part of a pane. */
function DropZone({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) {
  return <div aria-hidden="true" data-slot="drop-zone" className={cn("xs-dropzone", className)} {...props} />;
}

export { PaneTabStrip, PaneTab, DropZone };
