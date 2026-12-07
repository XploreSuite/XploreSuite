// SPDX-License-Identifier: AGPL-3.0-only
"use client";
//
// XploreSuite Breadcrumb: where a page sits (Files > Kovalam Spice > Invoices > 2026-27). A <nav>
// with an ordered list; the last item is the current page (aria-current="page", not a link). A long
// trail collapses its middle into a "…" button that opens a menu of the hidden levels (the library
// Menu, ./dropdown-menu). Look: styles/navigation.css .xs-crumbs.
//
//   <Breadcrumb aria-label="Folder" items={[
//     { label: "Files", href: "/files", icon: <Folder className="xs-ic" /> },
//     { label: "Kovalam Spice", href: "/files/kovalam" },
//     { label: "Invoices" },                       // last: the current page
//   ]} maxItems={4} />
//   Links: items with href render <a> (or `linkAs`, e.g. next/link); items with onSelect render a button.
import * as React from "react";
import { ChevronRight, MoreHorizontal } from "@/components/icons";
import { cn } from "@/lib/cn";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";

export interface BreadcrumbItem {
  label: string;
  href?: string;
  onSelect?: () => void;
  icon?: React.ReactNode;
  /** Stable key; defaults to the href or label and position. */
  id?: string;
}

export interface BreadcrumbProps extends Omit<React.HTMLAttributes<HTMLElement>, "children"> {
  items: ReadonlyArray<BreadcrumbItem>;
  /** The most items shown; more collapse the middle into a menu (at least 3: first, "…", last). Default 4. */
  maxItems?: number;
  /** How many items to keep before the "…" when collapsed. Default 1. */
  itemsBeforeCollapse?: number;
  /** The component a link renders with (default "a"); it receives href, className and children. */
  linkAs?: React.ElementType;
  /** Name of the "…" button. */
  moreLabel?: string;
  /** Name of the navigation landmark. */
  "aria-label"?: string;
}

function keyOf(item: BreadcrumbItem, i: number) {
  return item.id ?? `${i}:${item.href ?? item.label}`;
}

function Crumb({ item, current, LinkAs }: { item: BreadcrumbItem; current: boolean; LinkAs: React.ElementType }) {
  const inner = (
    <>
      {item.icon}
      <span>{item.label}</span>
    </>
  );
  if (current) {
    return (
      <span className="xs-crumb-link" aria-current="page" title={item.label}>
        {inner}
      </span>
    );
  }
  if (item.href) {
    return (
      <LinkAs className="xs-crumb-link" href={item.href} title={item.label} onClick={item.onSelect}>
        {inner}
      </LinkAs>
    );
  }
  if (item.onSelect) {
    return (
      <button type="button" className="xs-crumb-link" title={item.label} onClick={item.onSelect}>
        {inner}
      </button>
    );
  }
  return (
    <span className="xs-crumb-link" title={item.label}>
      {inner}
    </span>
  );
}

function Separator() {
  return (
    <span className="xs-crumb-sep" aria-hidden="true">
      <ChevronRight className="xs-ic" />
    </span>
  );
}

/* ---------------------------------------------------------------- parts for a composed trail
 * For a screen that lays its own trail out (Files: crumbs that take a drop, its own collapsing into
 * a ContextMenu): <nav><ol> <li> BreadcrumbSeparator + BreadcrumbButton, and BreadcrumbMoreButton.
 * The screen's <ol> sets the layout; the parts draw the .xs-crumb-* look. */

/** The chevron between two crumbs (.xs-crumb-sep). */
export const BreadcrumbSeparator = Separator;

export interface BreadcrumbButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  /** The level on screen (aria-current="page", bold). */
  current?: boolean;
  /** While something is dragged over it: ok = it takes the drop. */
  drop?: "ok" | null;
}

/** One crumb as a button (.xs-crumb-link): the label is cut with an ellipsis. */
export const BreadcrumbButton = React.forwardRef<HTMLButtonElement, BreadcrumbButtonProps>(
  ({ current, drop, className, children, type = "button", ...rest }, ref) => (
    <button
      ref={ref}
      type={type}
      className={cn("xs-crumb-link", className)}
      aria-current={current ? "page" : undefined}
      data-drop={drop ?? undefined}
      {...rest}
    >
      <span>{children}</span>
    </button>
  ),
);
BreadcrumbButton.displayName = "BreadcrumbButton";

/** The "…" button that opens the hidden levels (.xs-crumb-more); name it with aria-label. */
export const BreadcrumbMoreButton = React.forwardRef<HTMLButtonElement, React.ButtonHTMLAttributes<HTMLButtonElement>>(
  ({ className, type = "button", ...rest }, ref) => (
    <button ref={ref} type={type} className={cn("xs-crumb-more", className)} {...rest}>
      <MoreHorizontal className="xs-ic" aria-hidden="true" />
    </button>
  ),
);
BreadcrumbMoreButton.displayName = "BreadcrumbMoreButton";

/** A trail of the levels above the current page. See the file header. */
export const Breadcrumb = React.forwardRef<HTMLElement, BreadcrumbProps>(
  ({ items, maxItems = 4, itemsBeforeCollapse = 1, linkAs = "a", moreLabel = "Show hidden levels", className, "aria-label": ariaLabel = "Breadcrumb", ...rest }, ref) => {
    const max = Math.max(3, maxItems);
    const before = Math.max(1, Math.min(itemsBeforeCollapse, max - 2));
    const collapse = items.length > max;
    const after = max - before - 1;
    const head = collapse ? items.slice(0, before) : items;
    const hidden = collapse ? items.slice(before, items.length - after) : [];
    const tail = collapse ? items.slice(items.length - after) : [];
    const last = items.length - 1;

    const renderItem = (item: BreadcrumbItem, index: number) => (
      <li key={keyOf(item, index)} className="xs-crumb">
        {index > 0 && <Separator />}
        <Crumb item={item} current={index === last} LinkAs={linkAs} />
      </li>
    );

    return (
      <nav ref={ref} aria-label={ariaLabel} data-slot="breadcrumb" className={cn("xs-crumbs", className)} {...rest}>
        <ol>
          {head.map((item, i) => renderItem(item, i))}
          {collapse && (
            <li className="xs-crumb">
              <Separator />
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <button type="button" className="xs-crumb-more" aria-label={moreLabel} title={moreLabel}>
                    <MoreHorizontal className="xs-ic" aria-hidden="true" />
                  </button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="start">
                  {hidden.map((item, i) => {
                    const key = keyOf(item, before + i);
                    if (item.href) {
                      const LinkAs = linkAs;
                      return (
                        <DropdownMenuItem key={key} asChild onSelect={item.onSelect}>
                          <LinkAs href={item.href}>
                            {item.icon}
                            {item.label}
                          </LinkAs>
                        </DropdownMenuItem>
                      );
                    }
                    return (
                      <DropdownMenuItem key={key} onSelect={item.onSelect} disabled={!item.onSelect}>
                        {item.icon}
                        {item.label}
                      </DropdownMenuItem>
                    );
                  })}
                </DropdownMenuContent>
              </DropdownMenu>
            </li>
          )}
          {tail.map((item, i) => renderItem(item, items.length - after + i))}
        </ol>
      </nav>
    );
  },
);
Breadcrumb.displayName = "Breadcrumb";
