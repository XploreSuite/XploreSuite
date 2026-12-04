// SPDX-License-Identifier: AGPL-3.0-only
"use client";
// SidebarNav: the folder / tag / calendar list beside an app's content (styles/shell.css
// .xs-sidenav). Groups with a heading that can fold (aria-expanded, animated over --xs-dur-slow),
// items with an icon or a colour swatch, a count (unread in --xs-c-unread), the current item on the
// selection fill (aria-current="page"), nesting by depth, and a drop-target state while something is
// dragged over an item (data-drop ok / no). Tab reaches every item; Up/Down/Home/End move between them.
import * as React from "react";
import { ChevronDown as IconChevronDown } from "@/components/icons";
import { cn } from "@/lib/cn";
import { useRovingFocus } from "./app-rail";

export interface SidebarNavItem {
  id: string;
  label: string;
  icon?: React.ReactNode;
  /** A tag / calendar colour (any CSS colour); drawn as a dot instead of an icon. */
  swatch?: string;
  /** A count; tone unread draws it bold in the unread colour. */
  count?: number;
  countTone?: "unread" | "muted";
  /** The accessible name of the count ("12 unread"); default "<label>, <n> unread" for unread. */
  countLabel?: string;
  href?: string;
  /** Nesting level (0 = top). */
  depth?: number;
  disabled?: boolean;
  /** While dragging: ok = can drop here, no = cannot. */
  drop?: "ok" | "no" | null;
  /** Drag and drop handlers for this item (the consumer owns the data). */
  dropHandlers?: Pick<React.HTMLAttributes<HTMLElement>, "onDragEnter" | "onDragOver" | "onDragLeave" | "onDrop">;
  attrs?: Record<string, string | undefined>;
}

export interface SidebarNavGroup {
  id: string;
  /** Heading; without it the items stand alone. */
  label?: string;
  items: SidebarNavItem[];
  /** The heading folds the group. */
  collapsible?: boolean;
  /** Controlled open state. */
  open?: boolean;
  defaultOpen?: boolean;
  onOpenChange?: (open: boolean) => void;
  /** Buttons at the end of the heading (add folder ...). */
  actions?: React.ReactNode;
}

type LinkLike = React.ElementType<React.AnchorHTMLAttributes<HTMLAnchorElement> & { href: string }>;

export interface SidebarNavProps extends Omit<React.HTMLAttributes<HTMLElement>, "onSelect"> {
  groups: SidebarNavGroup[];
  /** The id of the current item. */
  current?: string | null;
  /** Name of the navigation landmark ("Folders"). */
  label: string;
  onSelect?: (id: string, event: React.MouseEvent<HTMLElement>) => void;
  linkAs?: LinkLike;
}

function Group({ group, current, onSelect, Link }: { group: SidebarNavGroup; current?: string | null; onSelect?: SidebarNavProps["onSelect"]; Link: LinkLike }) {
  const [uOpen, setUOpen] = React.useState(group.defaultOpen ?? true);
  const open = group.open ?? uOpen;
  const listId = React.useId();
  const hdId = React.useId();
  const toggle = () => {
    if (group.open === undefined) setUOpen(!open);
    group.onOpenChange?.(!open);
  };
  return (
    <div className="xs-sidenav-group" role="group" aria-labelledby={group.label ? hdId : undefined}>
      {group.label ? (
        group.collapsible ? (
          <div className="xs-sidenav-hdrow">
            <button type="button" id={hdId} className="xs-sidenav-hd" aria-expanded={open} aria-controls={listId} onClick={toggle}>
              <IconChevronDown className="xs-ic xs-chev" data-size="xs" aria-hidden />
              {group.label}
            </button>
            {group.actions ? <span className="xs-sidenav-hd-actions">{group.actions}</span> : null}
          </div>
        ) : (
          <div id={hdId} className="xs-sidenav-hd">
            {group.label}
            {group.actions ? <span className="xs-sidenav-hd-actions">{group.actions}</span> : null}
          </div>
        )
      ) : null}
      <div id={listId} className="xs-sidenav-list" data-closed={open ? undefined : ""}>
        <div>
          {group.items.map((it) => {
            const isCurrent = it.id === current;
            const n = it.count ?? 0;
            // The name starts with the visible label and count, written as shown (WCAG 2.5.3): "Inbox, 12 unread".
            const shown = n > 9999 ? "9999+" : n.toLocaleString("en-IN");
            const said = n > 0 ? (it.countLabel ?? (it.countTone === "unread" ? `${it.label}, ${shown} unread` : `${it.label}, ${shown}`)) : undefined;
            const props = {
              className: "xs-sidenav-item",
              "data-id": it.id,
              "data-drop": it.drop ?? undefined,
              "aria-current": isCurrent ? ("page" as const) : undefined,
              "aria-disabled": it.disabled ? ("true" as const) : undefined,
              "aria-label": said,
              style: it.depth ? ({ "--xs-depth": it.depth } as React.CSSProperties) : undefined,
              onClick: (e: React.MouseEvent<HTMLElement>) => {
                if (it.disabled) {
                  e.preventDefault();
                  return;
                }
                onSelect?.(it.id, e);
              },
              ...it.dropHandlers,
              ...it.attrs,
            };
            const body = (
              <>
                {it.swatch ? <span className="xs-sidenav-swatch" style={{ "--xs-swatch": it.swatch } as React.CSSProperties} aria-hidden="true" /> : it.icon}
                <span className="xs-sidenav-lbl">{it.label}</span>
                {n > 0 ? (
                  <>
                    {/* a word break between label and count, so the visible text reads "Inbox 12", not "Inbox12" */}
                    {" "}
                    <span className="xs-sidenav-count" data-tone={it.countTone === "unread" ? "unread" : undefined} aria-hidden="true">
                      {shown}
                    </span>
                  </>
                ) : null}
              </>
            );
            return it.href && !it.disabled ? (
              <Link key={it.id} href={it.href} {...props}>{body}</Link>
            ) : (
              <button key={it.id} type="button" {...props}>{body}</button>
            );
          })}
        </div>
      </div>
    </div>
  );
}

export const SidebarNav = React.forwardRef<HTMLElement, SidebarNavProps>(function SidebarNav({ groups, current, label, onSelect, linkAs, className, ...rest }, ref) {
  const onKeyDown = useRovingFocus("vertical", ".xs-sidenav-list:not([data-closed]) .xs-sidenav-item");
  const Link = (linkAs ?? "a") as LinkLike;
  return (
    <nav ref={ref} aria-label={label} className={cn("xs-sidenav", className)} onKeyDown={onKeyDown} {...rest}>
      {groups.map((g) => (
        <Group key={g.id} group={g} current={current} onSelect={onSelect} Link={Link} />
      ))}
    </nav>
  );
});
