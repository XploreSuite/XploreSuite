// SPDX-License-Identifier: AGPL-3.0-only
"use client";

import * as React from "react";
import { Filter } from "@/components/icons";
import { cn } from "@/lib/cn";
import { IconButton } from "./icon-button";
import { Count } from "./status-pill";

/* ------------------------------------------------------------------ ListHeader */

export interface ListHeaderProps extends Omit<React.HTMLAttributes<HTMLDivElement>, "title"> {
  /** The list's name: "Inbox". Drawn in the display font (Crisp Grid: 11px uppercase). */
  title: React.ReactNode;
  /** Heading level of the title. Default 2. */
  level?: 1 | 2 | 3 | 4 | 5 | 6;
  /** A count pill after the title (on the selection tint). */
  count?: number;
  /** What the count means, read instead of the bare number: "12 unread". */
  countLabel?: string;
  /** Adds the trailing filter button. */
  onFilter?: () => void;
  filterLabel?: string;
  /** The filter is applied: the button shows pressed. */
  filterActive?: boolean;
  /** More trailing buttons (IconButton tone="muted"), before the filter button. */
  actions?: React.ReactNode;
}

/** The head of a list pane (the mock's .lh): title, count pill, trailing icon buttons. */
function ListHeader({ title, level = 2, count, countLabel, onFilter, filterLabel = "Filter", filterActive, actions, className, ...props }: ListHeaderProps) {
  const H = `h${level}` as "h2";
  return (
    <div data-slot="list-header" className={cn("xs-list-hd", className)} {...props}>
      <H className="xs-list-hd-title">{title}</H>
      {count !== undefined ? <Count value={count} label={countLabel} /> : null}
      {actions || onFilter ? (
        <span className="xs-list-hd-actions">
          {actions}
          {onFilter ? (
            <IconButton label={filterLabel} size="icon" tone="muted" pressed={filterActive} onClick={onFilter}>
              <Filter className="xs-ic" aria-hidden />
            </IconButton>
          ) : null}
        </span>
      ) : null}
    </div>
  );
}

/* ------------------------------------------------------------------ ListRows (the container) */

type RowMode = "listbox" | "links" | "buttons";
const RowsContext = React.createContext<{ mode: RowMode }>({ mode: "buttons" });

export interface ListRowsProps extends React.HTMLAttributes<HTMLDivElement> {
  /**
   * listbox: rows are options (aria-selected), the list is one Tab stop and arrows move (a mail list).
   * links: rows are links (aria-current="page" on the open one). buttons (default): rows are buttons
   * (aria-current="true"). In every mode Up/Down/Home/End move between rows and the list is one Tab stop.
   */
  mode?: RowMode;
  /** The list's accessible name (required for a listbox). */
  label?: string;
  /** listbox only: several rows can be selected. */
  multiselectable?: boolean;
  /** listbox only: moving with the arrows also selects (clicks) the row. Default false. */
  selectionFollowsFocus?: boolean;
}

const ROW = "[data-xs-row]";
const useIsoLayoutEffect = typeof window === "undefined" ? React.useEffect : React.useLayoutEffect;

/** A column of ListRows (the mock's .msgs) with roving focus: one Tab stop, arrows inside. */
const ListRows = React.forwardRef<HTMLDivElement, ListRowsProps>(
  ({ mode = "buttons", label, multiselectable, selectionFollowsFocus, className, onKeyDown, onFocus, children, ...props }, ref) => {
    const inner = React.useRef<HTMLDivElement | null>(null);
    const last = React.useRef<HTMLElement | null>(null);
    const setRef = (el: HTMLDivElement | null) => {
      inner.current = el;
      if (typeof ref === "function") ref(el);
      else if (ref) ref.current = el;
    };
    const rows = () =>
      Array.from(inner.current?.querySelectorAll<HTMLElement>(ROW) ?? []).filter(
        (r) => r.closest(".xs-rows") === inner.current && r.dataset.disabled === undefined && r.getAttribute("aria-disabled") !== "true",
      );

    // One Tab stop: the row focused last, else the selected one, else the first.
    useIsoLayoutEffect(() => {
      const all = Array.from(inner.current?.querySelectorAll<HTMLElement>(ROW) ?? []);
      const enabled = rows();
      const current =
        (last.current && enabled.includes(last.current) ? last.current : null) ??
        enabled.find((r) => r.getAttribute("aria-selected") === "true" || (r.hasAttribute("aria-current") && r.getAttribute("aria-current") !== "false")) ??
        enabled[0];
      for (const r of all) r.tabIndex = r === current ? 0 : -1;
    });

    const move = (to: HTMLElement | undefined) => {
      if (!to) return;
      for (const r of rows()) r.tabIndex = r === to ? 0 : -1;
      last.current = to;
      to.focus();
      to.scrollIntoView?.({ block: "nearest" });
      if (mode === "listbox" && selectionFollowsFocus) to.click();
    };

    return (
      <div
        ref={setRef}
        data-slot="list-rows"
        role={mode === "listbox" ? "listbox" : undefined}
        aria-label={label}
        aria-multiselectable={mode === "listbox" && multiselectable ? true : undefined}
        className={cn("xs-rows", className)}
        onFocus={(e) => {
          onFocus?.(e);
          const row = (e.target as HTMLElement).closest<HTMLElement>(ROW);
          if (row && row.closest(".xs-rows") === inner.current) {
            last.current = row;
            for (const r of rows()) r.tabIndex = r === row ? 0 : -1;
          }
        }}
        onKeyDown={(e) => {
          onKeyDown?.(e);
          if (e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey) return;
          const list = rows();
          const at = list.indexOf((e.target as HTMLElement).closest<HTMLElement>(ROW) as HTMLElement);
          if (at < 0) return;
          let to: HTMLElement | undefined;
          if (e.key === "ArrowDown") to = list[Math.min(at + 1, list.length - 1)];
          else if (e.key === "ArrowUp") to = list[Math.max(at - 1, 0)];
          else if (e.key === "Home") to = list[0];
          else if (e.key === "End") to = list[list.length - 1];
          else if (mode === "listbox" && (e.key === "Enter" || e.key === " ")) {
            e.preventDefault();
            list[at].click();
            return;
          } else return;
          e.preventDefault();
          move(to);
        }}
        {...props}
      >
        <RowsContext.Provider value={{ mode }}>{children}</RowsContext.Provider>
      </div>
    );
  },
);
ListRows.displayName = "ListRows";

/* ------------------------------------------------------------------ ListRow */

export interface ListRowProps extends Omit<React.HTMLAttributes<HTMLElement>, "title" | "onSelect"> {
  /** First line: the sender, the contact, the file name (unused in free layout). */
  from?: React.ReactNode;
  /** Second line (bold when unread): the subject. */
  subject?: React.ReactNode;
  /** Third line, muted: the snippet. */
  snippet?: React.ReactNode;
  /** Top right, muted and tabular: "10:42", "Yesterday". */
  time?: React.ReactNode;
  /** The machine-readable time for <time dateTime>. */
  dateTime?: string;
  /** Icons before the time (attachment, flag); decorative unless they carry their own label. */
  meta?: React.ReactNode;
  /** A leading avatar or icon (between the unread dot and the text). */
  leading?: React.ReactNode;
  /** Unread: the dot scales in, the first two lines go bold, and screen readers hear `unreadLabel`. */
  unread?: boolean;
  unreadLabel?: string;
  /** The open / selected row: primary-soft fill (Crisp Grid and Bold Navy: a bar at the start edge). */
  selected?: boolean;
  disabled?: boolean;
  /** A link row (the list is in mode="links"). */
  href?: string;
  /** The component a link row renders (a router Link); default <a>. */
  linkComponent?: React.ElementType;
  /** Called when the row is activated (click, Enter, Space). */
  onSelect?: () => void;
  /**
   * "free": the screen lays the row's parts out itself (children, with the xs-row-* parts and
   * ListRowParts); the row keeps its look (fill, hover, selection, focus ring, unread weight, press).
   */
  layout?: "free";
  /**
   * "row": a row of a (tree)grid the list around it manages (role="row", the caller passes its ARIA
   * and keyboard props); not an option, link or button. Selection then reads aria-selected/aria-current.
   * "listitem": an item of a plain role="list" that holds controls of its own (a checkbox, a menu
   * button); a click on the row runs onSelect. Mark the open one with data-selected.
   * "option": an option of a listbox the list around it manages (its own roving focus and keys, not
   * ListRows); the caller passes aria-selected and tabIndex.
   */
  rowRole?: "row" | "listitem" | "option";
  /** Ticked for a batch action: the selection fill and a ring inside the edge. */
  checked?: boolean;
  /** Held down (a long press on touch): the hover fill, pressed in. */
  pressed?: boolean;
  /** Being dragged: faded. */
  dragging?: boolean;
  /** Read rows on the sunken ground (the one-line Gmail-like layout marks unread by fill and weight). */
  readFill?: boolean;
  /** The row's parts in free layout. */
  children?: React.ReactNode;
  /**
   * false: no unread-dot column (a row that is never unread: a group's member, a duplicate card), so
   * its leading avatar or first line starts at the row's inline inset like the text around it.
   */
  dot?: boolean;
}

/**
 * One row of a list (the mock's .msg): unread dot, sender and time, subject, snippet. Inside ListRows it
 * is an option, a link or a button by the list's mode; selection is aria-selected (option) or
 * aria-current (link, button), never colour alone.
 */
const ListRow = React.forwardRef<HTMLElement, ListRowProps>(
  (
    {
      from, subject, snippet, time, dateTime, meta, leading, unread, unreadLabel = "unread", selected, disabled, href, linkComponent, onSelect, onClick,
      layout, rowRole, checked, pressed, dragging, readFill, children, dot = true, className, ...props
    },
    ref,
  ) => {
    const { mode } = React.useContext(RowsContext);
    const body = layout === "free" ? children : (
      <>
        {dot ? <span className="xs-row-dot" aria-hidden="true" /> : null}
        {leading ? <span className="xs-row-lead">{leading}</span> : null}
        <span className="xs-row-from">
          {from}
          {unread ? <span className="xs-sr"> ({unreadLabel})</span> : null}
        </span>
        {time !== undefined || meta ? (
          <span className="xs-row-end">
            {meta}
            {time !== undefined ? (
              dateTime ? <time className="xs-row-time" dateTime={dateTime}>{time}</time> : <span className="xs-row-time">{time}</span>
            ) : null}
          </span>
        ) : null}
        {subject !== undefined ? <span className="xs-row-subj">{subject}</span> : null}
        {snippet !== undefined ? <span className="xs-row-snip">{snippet}</span> : null}
      </>
    );
    const common = {
      "data-slot": "list-row",
      "data-xs-row": "",
      "data-unread": unread ? "" : undefined,
      "data-leading": leading && layout !== "free" ? "" : undefined,
      "data-no-dot": !dot && layout !== "free" ? "" : undefined,
      "data-layout": layout,
      "data-checked": checked ? "" : undefined,
      "data-pressed": pressed ? "" : undefined,
      "data-dragging": dragging ? "" : undefined,
      "data-read-fill": readFill ? "" : undefined,
      className: cn("xs-row focus-inset", className),
      onClick: (e: React.MouseEvent<HTMLElement>) => {
        if (disabled) {
          e.preventDefault();
          return;
        }
        onClick?.(e);
        if (!e.defaultPrevented) onSelect?.();
      },
      ...props,
    };
    if (rowRole === "row" || rowRole === "listitem" || rowRole === "option") {
      return (
        <div ref={ref as React.Ref<HTMLDivElement>} role={rowRole} aria-disabled={disabled || undefined} {...common}>
          {body}
        </div>
      );
    }
    if (mode === "listbox") {
      return (
        <div
          ref={ref as React.Ref<HTMLDivElement>}
          role="option"
          aria-selected={!!selected}
          aria-disabled={disabled || undefined}
          {...common}
        >
          {body}
        </div>
      );
    }
    if (href !== undefined) {
      const A = linkComponent ?? "a";
      return (
        <A ref={ref} href={disabled ? undefined : href} aria-current={selected ? "page" : undefined} aria-disabled={disabled || undefined} {...common}>
          {body}
        </A>
      );
    }
    return (
      <button
        ref={ref as React.Ref<HTMLButtonElement>}
        type="button"
        aria-current={selected ? "true" : undefined}
        aria-disabled={disabled || undefined}
        {...(common as React.ButtonHTMLAttributes<HTMLButtonElement>)}
      >
        {body}
      </button>
    );
  },
);
ListRow.displayName = "ListRow";

export { ListHeader, ListRows, ListRow };
