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
 * One tab (role tab). Clicks and keys are the screen's (onClick, onKeyDown pass through); the close
 * button stops its click from activating the tab and is reachable by Tab on the selected tab only.
 */
const PaneTab = React.forwardRef<HTMLDivElement, PaneTabProps>(
  ({ label, icon, selected = false, focused = false, drop, onClose, closeLabel = "Close", className, tabIndex, ...props }, ref) => (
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
    >
      {icon}
      <span className="xs-panetab-label" title={label}>
        {label}
      </span>
      {onClose ? (
        <button
          type="button"
          className="xs-panetab-close"
          aria-label={closeLabel}
          title={closeLabel}
          tabIndex={selected ? 0 : -1}
          onClick={(e) => {
            e.stopPropagation();
            onClose();
          }}
        >
          <X className="xs-ic" aria-hidden="true" />
        </button>
      ) : null}
    </div>
  ),
);
PaneTab.displayName = "PaneTab";

/** Where a dragged tab or item would open: absolutely placed by the screen over part of a pane. */
function DropZone({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) {
  return <div aria-hidden="true" data-slot="drop-zone" className={cn("xs-dropzone", className)} {...props} />;
}

export { PaneTabStrip, PaneTab, DropZone };
