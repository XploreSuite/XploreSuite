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
  /** A count; tone unread draws it bold in the unread colour, bad in the danger colour (overdue tasks). */
  count?: number;
  countTone?: "unread" | "muted" | "bad";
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
  /** The items as data. Leave out (or empty) to compose the list from parts as children instead
   *  (SidebarNavHeader, SidebarNavRow ...: a folder tree with its own expand, drag and menus). */
  groups?: SidebarNavGroup[];
  /** Composed lists: the content (styles/mail-shell.css), drawn after any groups. */
  children?: React.ReactNode;
  /** Composed lists folded to one column of icons (square items, counter at the corner). */
  folded?: boolean;
  /** Folded with the names shown beside the icons (the column widened over the page). */
  labels?: boolean;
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
                    <span className="xs-sidenav-count" data-tone={it.countTone === "unread" || it.countTone === "bad" ? it.countTone : undefined} aria-hidden="true">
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

export const SidebarNav = React.forwardRef<HTMLElement, SidebarNavProps>(function SidebarNav(
  { groups = [], current, label, onSelect, linkAs, folded, labels, children, className, ...rest },
  ref,
) {
  const onKeyDown = useRovingFocus("vertical", ".xs-sidenav-list:not([data-closed]) .xs-sidenav-item");
  const Link = (linkAs ?? "a") as LinkLike;
  return (
    <nav
      ref={ref}
      aria-label={label}
      className={cn("xs-sidenav", className)}
      data-composed={children !== undefined ? "" : undefined}
      data-folded={folded ? "" : undefined}
      data-labels={folded && labels ? "" : undefined}
      onKeyDown={onKeyDown}
      {...rest}
    >
      {groups.map((g) => (
        <Group key={g.id} group={g} current={current} onSelect={onSelect} Link={Link} />
      ))}
      {children}
    </nav>
  );
});

/* ---------------------------------------------------------------- parts for composed lists */

export interface SidebarNavRowProps extends React.HTMLAttributes<HTMLDivElement> {
  /** The open item (selection fill, bold). Put aria-current on the row's own button. */
  current?: boolean;
  /** While something is dragged over it: ok = it takes the drop. */
  drop?: "ok" | null;
  /** A placeholder entry that cannot be opened (muted, no hover). */
  virtual?: boolean;
  /** A click anywhere on the row opens it (pointer cursor, no text selection). */
  clickable?: boolean;
}

/** One row of a composed list (.xs-sidenav-row): holds a SidebarNavTwisty, the row's own button
 *  (.xs-sidenav-main) and its counts; draws hover, the current item and a drop target. */
export const SidebarNavRow = React.forwardRef<HTMLDivElement, SidebarNavRowProps>(function SidebarNavRow(
  { current, drop, virtual, clickable, className, ...rest },
  ref,
) {
  return (
    <div
      ref={ref}
      className={cn("xs-sidenav-row", className)}
      data-current={current ? "" : undefined}
      data-drop={drop ?? undefined}
      data-virtual={virtual ? "" : undefined}
      data-clickable={clickable ? "" : undefined}
      {...rest}
    />
  );
});

export interface SidebarNavTwistyProps extends Omit<React.ButtonHTMLAttributes<HTMLButtonElement>, "aria-label"> {
  expanded: boolean;
  /** "Expand Projects" / "Collapse Projects". */
  label: string;
}

/** The expand toggle of a row with children: 24px to hit, the chevron turns (.xs-sidenav-twisty). */
export const SidebarNavTwisty = React.forwardRef<HTMLButtonElement, SidebarNavTwistyProps>(function SidebarNavTwisty(
  { expanded, label, className, type = "button", ...rest },
  ref,
) {
  return (
    <button ref={ref} type={type} aria-expanded={expanded} aria-label={label} className={cn("xs-sidenav-twisty", className)} {...rest}>
      <IconChevronDown className="xs-ic" data-size="xs" aria-hidden />
    </button>
  );
});

export interface SidebarNavHeaderProps extends Omit<React.HTMLAttributes<HTMLDivElement>, "onToggle"> {
  label: string;
  expanded: boolean;
  onToggle: () => void;
  /** A sub-section (an account inside a group): not set in capitals, a size smaller. */
  sub?: boolean;
  /** A small icon before the label. */
  icon?: React.ReactNode;
  /** A short note after the label (how many accounts have loaded). */
  status?: React.ReactNode;
  /** Buttons at the end (IconButton size icon-sm tone muted). */
  actions?: React.ReactNode;
  /** Attributes for the toggle button (data-testid ...). */
  toggleProps?: Record<string, string | undefined>;
  /** While a header is dragged to a new place: the line where it lands. */
  dropLine?: "before" | "after" | null;
  /** This header is being dragged. */
  dragging?: boolean;
}

/** A section heading that folds its section (.xs-sidenav-hdrow > button.xs-sidenav-hd). */
export const SidebarNavHeader = React.forwardRef<HTMLDivElement, SidebarNavHeaderProps>(function SidebarNavHeader(
  { label, expanded, onToggle, sub, icon, status, actions, toggleProps, dropLine, dragging, className, ...rest },
  ref,
) {
  return (
    <div
      ref={ref}
      className={cn("xs-sidenav-hdrow", className)}
      data-sub={sub ? "" : undefined}
      data-drop-line={dropLine ?? undefined}
      data-dragging={dragging ? "" : undefined}
      {...rest}
    >
      <button type="button" className="xs-sidenav-hd" aria-expanded={expanded} onClick={onToggle} {...toggleProps}>
        <IconChevronDown className="xs-ic xs-chev" data-size="xs" aria-hidden />
        {icon}
        <span className="xs-sidenav-hd-lbl" title={label}>{label}</span>
        {status}
      </button>
      {actions ? <span className="xs-sidenav-hd-actions">{actions}</span> : null}
    </div>
  );
});

export interface SidebarNavLabelProps extends React.HTMLAttributes<HTMLDivElement> {
  /** A small icon before the label. */
  icon?: React.ReactNode;
}

/** A heading that does not fold: the name of a sub-list inside a section ("Address books", "Shared by
 *  Asha"), in the sub-section look (.xs-sidenav-hdrow[data-sub] > .xs-sidenav-hd, not set in capitals). */
export const SidebarNavLabel = React.forwardRef<HTMLDivElement, SidebarNavLabelProps>(function SidebarNavLabel(
  { icon, children, className, ...rest },
  ref,
) {
  return (
    <div ref={ref} className={cn("xs-sidenav-hdrow", className)} data-sub="" {...rest}>
      <div className="xs-sidenav-hd">
        {icon}
        <span className="xs-sidenav-hd-lbl">{children}</span>
      </div>
    </div>
  );
});

/** The row's own button in a composed list (.xs-sidenav-main): opens the item; the keyboard target.
 *  Put aria-current="page" on it for the open item. Children: a .xs-sidenav-glyph, the label
 *  (.xs-sidenav-lbl) and anything else that belongs inside the button. */
export const SidebarNavButton = React.forwardRef<HTMLButtonElement, React.ButtonHTMLAttributes<HTMLButtonElement>>(function SidebarNavButton(
  { className, type = "button", ...rest },
  ref,
) {
  return <button ref={ref} type={type} className={cn("xs-sidenav-main", className)} {...rest} />;
});

export interface SidebarNavNoteProps extends React.HTMLAttributes<HTMLParagraphElement> {
  /** warn: a state the user should know about (an auto-reply is on). */
  tone?: "warn";
  /** A rule under it (the note heads the list). */
  ruled?: boolean;
}

/** A one-line note in the list (demo mode, an auto-reply that is on, which account this is). */
export const SidebarNavNote = React.forwardRef<HTMLDivElement, SidebarNavNoteProps>(function SidebarNavNote(
  { tone, ruled, className, ...rest },
  ref,
) {
  return <div ref={ref} className={cn("xs-sidenav-note", className)} data-tone={tone} data-ruled={ruled ? "" : undefined} {...rest} />;
});

/** A link-like button inside a SidebarNavNote (opens the setting the note is about). */
export const SidebarNavNoteButton = React.forwardRef<HTMLButtonElement, React.ButtonHTMLAttributes<HTMLButtonElement>>(function SidebarNavNoteButton(
  { className, type = "button", ...rest },
  ref,
) {
  return <button ref={ref} type={type} className={cn("xs-sidenav-note-link", className)} {...rest} />;
});

/** A thin rule between sections (the folded column's separator). */
export function SidebarNavSeparator(props: React.HTMLAttributes<HTMLDivElement>) {
  return <div aria-hidden="true" {...props} className={cn("xs-sidenav-sep", props.className)} />;
}
