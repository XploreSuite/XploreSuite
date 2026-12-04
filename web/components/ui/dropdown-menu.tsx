// SPDX-License-Identifier: AGPL-3.0-only
"use client";

// XploreSuite Menu. Look: styles/overlays.css (.xs-menu, .xs-menu-item ...), the mock's .menu: 6px
// padding, a soft control border, the card radius, the pop shadow, rows of 8px 10px that tint on hover.
// Opens with --xs-motion-menu (Radix data-state="open|closed" drives enter and exit).
//
// Radix menu: role menu/menuitem(checkbox|radio), arrow keys and typeahead, Escape closes and
// returns focus to the trigger, submenus open with ArrowRight (ArrowLeft in RTL).
// For right-click menus in the mail views use ./context-menu instead.
//
//   <DropdownMenu>
//     <DropdownMenuTrigger asChild><Button variant="ghost">More</Button></DropdownMenuTrigger>
//     <DropdownMenuContent align="end">
//       <DropdownMenuItem><IconReply />Forward<DropdownMenuShortcut>F</DropdownMenuShortcut></DropdownMenuItem>
//       <DropdownMenuSeparator />
//       <DropdownMenuItem variant="destructive"><IconTrash />Delete</DropdownMenuItem>
//     </DropdownMenuContent>
//   </DropdownMenu>
//
// MenuPanel and its parts draw the same menu open and in place (the gallery, a preview), without Radix.

import * as React from "react";
import * as DropdownMenuPrimitive from "@radix-ui/react-dropdown-menu";
import { Check, ChevronRight, Circle } from "@/components/icons";
import { cn } from "@/lib/cn";

const DropdownMenu = DropdownMenuPrimitive.Root;
const DropdownMenuTrigger = DropdownMenuPrimitive.Trigger;
const DropdownMenuGroup = DropdownMenuPrimitive.Group;
const DropdownMenuPortal = DropdownMenuPrimitive.Portal;
const DropdownMenuSub = DropdownMenuPrimitive.Sub;
const DropdownMenuRadioGroup = DropdownMenuPrimitive.RadioGroup;

// Layout only (z-index, the room the window leaves, scrolling): a caller's class can change it.
const CONTENT_LAYOUT = "z-50 max-h-[var(--radix-dropdown-menu-content-available-height)] overflow-y-auto overflow-x-hidden";

const DropdownMenuContent = React.forwardRef<
  React.ComponentRef<typeof DropdownMenuPrimitive.Content>,
  React.ComponentPropsWithoutRef<typeof DropdownMenuPrimitive.Content>
>(({ className, sideOffset = 6, collisionPadding = 8, ...props }, ref) => (
  <DropdownMenuPrimitive.Portal>
    <DropdownMenuPrimitive.Content
      ref={ref}
      data-slot="dropdown-menu-content"
      sideOffset={sideOffset}
      collisionPadding={collisionPadding}
      className={cn("xs-menu", CONTENT_LAYOUT, className)}
      {...props}
    />
  </DropdownMenuPrimitive.Portal>
));
DropdownMenuContent.displayName = "DropdownMenuContent";

type ItemVariant = "default" | "destructive";

const DropdownMenuItem = React.forwardRef<
  React.ComponentRef<typeof DropdownMenuPrimitive.Item>,
  React.ComponentPropsWithoutRef<typeof DropdownMenuPrimitive.Item> & { inset?: boolean; variant?: ItemVariant }
>(({ className, inset, variant = "default", ...props }, ref) => (
  <DropdownMenuPrimitive.Item
    ref={ref}
    data-slot="dropdown-menu-item"
    data-variant={variant === "destructive" ? "danger" : "default"}
    data-inset={inset ? "" : undefined}
    className={cn("xs-menu-item", className)}
    {...props}
  />
));
DropdownMenuItem.displayName = "DropdownMenuItem";

const DropdownMenuCheckboxItem = React.forwardRef<
  React.ComponentRef<typeof DropdownMenuPrimitive.CheckboxItem>,
  React.ComponentPropsWithoutRef<typeof DropdownMenuPrimitive.CheckboxItem>
>(({ className, children, ...props }, ref) => (
  <DropdownMenuPrimitive.CheckboxItem ref={ref} data-slot="dropdown-menu-checkbox-item" className={cn("xs-menu-item", className)} {...props}>
    <span className="xs-menu-ind" data-kind="check">
      <DropdownMenuPrimitive.ItemIndicator>
        <Check aria-hidden="true" />
      </DropdownMenuPrimitive.ItemIndicator>
    </span>
    {children}
  </DropdownMenuPrimitive.CheckboxItem>
));
DropdownMenuCheckboxItem.displayName = "DropdownMenuCheckboxItem";

const DropdownMenuRadioItem = React.forwardRef<
  React.ComponentRef<typeof DropdownMenuPrimitive.RadioItem>,
  React.ComponentPropsWithoutRef<typeof DropdownMenuPrimitive.RadioItem>
>(({ className, children, ...props }, ref) => (
  <DropdownMenuPrimitive.RadioItem ref={ref} data-slot="dropdown-menu-radio-item" className={cn("xs-menu-item", className)} {...props}>
    <span className="xs-menu-ind" data-kind="radio">
      <DropdownMenuPrimitive.ItemIndicator>
        <Circle aria-hidden="true" />
      </DropdownMenuPrimitive.ItemIndicator>
    </span>
    {children}
  </DropdownMenuPrimitive.RadioItem>
));
DropdownMenuRadioItem.displayName = "DropdownMenuRadioItem";

const DropdownMenuLabel = React.forwardRef<
  React.ComponentRef<typeof DropdownMenuPrimitive.Label>,
  React.ComponentPropsWithoutRef<typeof DropdownMenuPrimitive.Label> & { inset?: boolean }
>(({ className, inset, ...props }, ref) => (
  <DropdownMenuPrimitive.Label
    ref={ref}
    data-slot="dropdown-menu-label"
    data-inset={inset ? "" : undefined}
    className={cn("xs-menu-label", className)}
    {...props}
  />
));
DropdownMenuLabel.displayName = "DropdownMenuLabel";

const DropdownMenuSeparator = React.forwardRef<
  React.ComponentRef<typeof DropdownMenuPrimitive.Separator>,
  React.ComponentPropsWithoutRef<typeof DropdownMenuPrimitive.Separator>
>(({ className, ...props }, ref) => (
  <DropdownMenuPrimitive.Separator ref={ref} data-slot="dropdown-menu-separator" className={cn("xs-menu-sep", className)} {...props} />
));
DropdownMenuSeparator.displayName = "DropdownMenuSeparator";

function DropdownMenuShortcut({ className, ...props }: React.HTMLAttributes<HTMLSpanElement>) {
  return <span data-slot="dropdown-menu-shortcut" className={cn("xs-menu-kbd", className)} {...props} />;
}

const DropdownMenuSubTrigger = React.forwardRef<
  React.ComponentRef<typeof DropdownMenuPrimitive.SubTrigger>,
  React.ComponentPropsWithoutRef<typeof DropdownMenuPrimitive.SubTrigger> & { inset?: boolean }
>(({ className, inset, children, ...props }, ref) => (
  <DropdownMenuPrimitive.SubTrigger
    ref={ref}
    data-slot="dropdown-menu-sub-trigger"
    data-inset={inset ? "" : undefined}
    className={cn("xs-menu-item", className)}
    {...props}
  >
    {children}
    <ChevronRight className="xs-menu-chev" aria-hidden="true" />
  </DropdownMenuPrimitive.SubTrigger>
));
DropdownMenuSubTrigger.displayName = "DropdownMenuSubTrigger";

const DropdownMenuSubContent = React.forwardRef<
  React.ComponentRef<typeof DropdownMenuPrimitive.SubContent>,
  React.ComponentPropsWithoutRef<typeof DropdownMenuPrimitive.SubContent>
>(({ className, sideOffset = 4, ...props }, ref) => (
  <DropdownMenuPrimitive.Portal>
    <DropdownMenuPrimitive.SubContent
      ref={ref}
      data-slot="dropdown-menu-content"
      sideOffset={sideOffset}
      className={cn("xs-menu", "z-50 overflow-hidden", className)}
      {...props}
    />
  </DropdownMenuPrimitive.Portal>
));
DropdownMenuSubContent.displayName = "DropdownMenuSubContent";

// ─── The menu drawn open, in place (no Radix, no portal) ─────────

/** A menu panel drawn open where it stands: the gallery, previews, a host's own static menu. */
const MenuPanel = React.forwardRef<HTMLDivElement, React.HTMLAttributes<HTMLDivElement> & { label?: string; animate?: boolean }>(
  ({ className, label, animate = false, ...props }, ref) => (
    <div
      ref={ref}
      role="menu"
      aria-label={label}
      aria-orientation="vertical"
      data-state={animate ? "open" : undefined}
      className={cn("xs-menu", className)}
      {...props}
    />
  ),
);
MenuPanel.displayName = "MenuPanel";

export interface MenuPanelItemProps extends Omit<React.ButtonHTMLAttributes<HTMLButtonElement>, "children"> {
  icon?: React.ReactNode;
  children: React.ReactNode;
  /** A second line under the label (why it is disabled, where it goes). */
  hint?: React.ReactNode;
  shortcut?: React.ReactNode;
  danger?: boolean;
  /** Drawn as the row the keyboard or pointer is on. */
  highlighted?: boolean;
  /** A checkbox or radio row: its mark in the icon column. */
  kind?: "checkbox" | "radio";
  checked?: boolean;
  /** Opens a submenu: a chevron at the end. */
  submenu?: boolean;
  /** Its submenu is open. */
  open?: boolean;
}

/** One row of a MenuPanel. */
function MenuPanelItem({ icon, children, hint, shortcut, danger, highlighted, kind, checked, submenu, open, disabled, className, ...props }: MenuPanelItemProps) {
  const role = kind === "radio" ? "menuitemradio" : kind === "checkbox" ? "menuitemcheckbox" : "menuitem";
  return (
    <button
      type="button"
      role={role}
      aria-checked={kind ? !!checked : undefined}
      aria-haspopup={submenu ? "menu" : undefined}
      aria-expanded={submenu ? !!open : undefined}
      disabled={disabled}
      data-variant={danger ? "danger" : undefined}
      data-highlighted={highlighted ? "" : undefined}
      className={cn("xs-menu-item", className)}
      {...props}
    >
      {kind ? (
        <span className="xs-menu-ind" data-kind={kind === "radio" ? "radio" : "check"} aria-hidden="true">
          {checked ? kind === "radio" ? <Circle /> : <Check /> : null}
        </span>
      ) : (
        icon
      )}
      <span className="xs-menu-text">
        {children}
        {hint ? <span className="xs-menu-hint">{hint}</span> : null}
      </span>
      {shortcut ? <kbd className="xs-menu-kbd">{shortcut}</kbd> : null}
      {submenu ? <ChevronRight className="xs-menu-chev" aria-hidden="true" /> : null}
    </button>
  );
}

function MenuPanelLabel({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) {
  return <div className={cn("xs-menu-label", className)} {...props} />;
}

function MenuPanelSeparator({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) {
  return <div role="separator" className={cn("xs-menu-sep", className)} {...props} />;
}

export {
  DropdownMenu,
  DropdownMenuTrigger,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuCheckboxItem,
  DropdownMenuRadioItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuShortcut,
  DropdownMenuGroup,
  DropdownMenuPortal,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuRadioGroup,
  MenuPanel,
  MenuPanelItem,
  MenuPanelLabel,
  MenuPanelSeparator,
};
