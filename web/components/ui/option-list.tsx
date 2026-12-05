// SPDX-License-Identifier: AGPL-3.0-only
"use client";

import * as React from "react";
import { cn } from "@/lib/cn";

const OPTION = '[role="option"]';
const TYPE_AHEAD_MS = 600;

function usable(list: HTMLElement): HTMLElement[] {
  return Array.from(list.querySelectorAll<HTMLElement>(OPTION)).filter(
    (el) => !(el as HTMLButtonElement).disabled && el.getAttribute("aria-disabled") !== "true",
  );
}

function words(el: HTMLElement): string {
  return (el.querySelector<HTMLElement>("[data-option-label]")?.textContent ?? el.textContent ?? "").trim().toLowerCase();
}

export interface OptionListProps extends React.HTMLAttributes<HTMLDivElement> {
  /** The list's name (the dialog's title, "Move to"). */
  label?: string;
}

/**
 * A list of choices drawn in place, in a dialog or a panel (role="listbox"; rows are OptionRow): one
 * Tab stop, Up / Down / Home / End move between the choices that can be picked, typed letters jump to
 * the next choice that starts with them, Enter or Space picks (the row is a button). The choice the
 * focus is on is the selected one (aria-selected). The rows may sit inside wrappers (groups, indents).
 * Look: styles/inputs.css .xs-option, the Select's option row.
 */
const OptionList = React.forwardRef<HTMLDivElement, OptionListProps>(function OptionList(
  { label, className, onKeyDown, onFocus, children, ...props },
  forwardedRef,
) {
  const ref = React.useRef<HTMLDivElement>(null);
  React.useImperativeHandle(forwardedRef, () => ref.current as HTMLDivElement);
  const active = React.useRef<HTMLElement | null>(null);
  const typed = React.useRef({ text: "", at: 0 });

  // One Tab stop: the row the focus was last on, else the first that can be picked.
  React.useLayoutEffect(() => {
    const list = ref.current;
    if (!list) return;
    const all = Array.from(list.querySelectorAll<HTMLElement>(OPTION));
    const rows = usable(list);
    const stop = active.current && rows.includes(active.current) ? active.current : rows[0];
    for (const el of all) {
      el.tabIndex = el === stop ? 0 : -1;
      if (!el.hasAttribute("data-fixed-selection")) el.setAttribute("aria-selected", el === active.current ? "true" : "false");
    }
  });

  const go = (el: HTMLElement | undefined) => {
    if (!el) return;
    el.focus();
    el.scrollIntoView?.({ block: "nearest" });
  };

  return (
    <div
      ref={ref}
      role="listbox"
      aria-label={label}
      data-slot="option-list"
      className={cn("xs-optlist", className)}
      onFocus={(e) => {
        onFocus?.(e);
        const list = ref.current;
        const row = (e.target as HTMLElement).closest<HTMLElement>(OPTION);
        if (!list || !row || !list.contains(row)) return;
        active.current = row;
        for (const el of Array.from(list.querySelectorAll<HTMLElement>(OPTION))) {
          el.tabIndex = el === row ? 0 : -1;
          if (!el.hasAttribute("data-fixed-selection")) el.setAttribute("aria-selected", el === row ? "true" : "false");
        }
      }}
      onKeyDown={(e) => {
        onKeyDown?.(e);
        if (e.defaultPrevented) return;
        const list = ref.current;
        if (!list) return;
        const rows = usable(list);
        if (rows.length === 0) return;
        const at = rows.indexOf(document.activeElement as HTMLElement);
        switch (e.key) {
          case "ArrowDown":
            e.preventDefault();
            go(rows[at < 0 ? 0 : Math.min(rows.length - 1, at + 1)]);
            return;
          case "ArrowUp":
            e.preventDefault();
            go(rows[at < 0 ? rows.length - 1 : Math.max(0, at - 1)]);
            return;
          case "Home":
            e.preventDefault();
            go(rows[0]);
            return;
          case "End":
            e.preventDefault();
            go(rows[rows.length - 1]);
            return;
        }
        if (e.key.length !== 1 || e.ctrlKey || e.metaKey || e.altKey || e.key === " ") return;
        const now = Date.now();
        const text = now - typed.current.at > TYPE_AHEAD_MS ? e.key.toLowerCase() : typed.current.text + e.key.toLowerCase();
        typed.current = { text, at: now };
        // A repeated single letter steps through the rows that start with it.
        const single = text.split("").every((c) => c === text[0]);
        const needle = single ? text[0] : text;
        const from = single || at < 0 ? at + 1 : at;
        const order = [...rows.slice(from), ...rows.slice(0, from)];
        const hit = order.find((el) => words(el).startsWith(needle));
        if (hit) {
          e.preventDefault();
          go(hit);
        }
      }}
      {...props}
    >
      {children}
    </div>
  );
});

export interface OptionRowProps extends Omit<React.ButtonHTMLAttributes<HTMLButtonElement>, "children"> {
  /** A leading icon (className "xs-ic") or a SwatchDot. */
  icon?: React.ReactNode;
  children: React.ReactNode;
  /** touch: the phone panel's 44px row. */
  size?: "md" | "touch";
  /** Set to draw a fixed selection; leave it out and OptionList marks the row the focus is on. */
  selected?: boolean;
}

/** One choice of an OptionList: a button with role="option" (Enter, Space and a click pick it). */
const OptionRow = React.forwardRef<HTMLButtonElement, OptionRowProps>(function OptionRow(
  { icon, children, size = "md", selected, type = "button", className, ...props },
  ref,
) {
  return (
    <button
      ref={ref}
      type={type}
      role="option"
      aria-selected={selected}
      data-fixed-selection={selected === undefined ? undefined : ""}
      data-slot="option-row"
      data-size={size === "touch" ? "touch" : undefined}
      className={cn("xs-option xs-optrow", className)}
      {...props}
    >
      {icon}
      <span className="xs-optrow-label" data-option-label="">{children}</span>
    </button>
  );
});

/** A group's name drawn inside an OptionList ("Recent", an account); OptionGroup names its group with it. */
function OptionGroupLabel({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) {
  return <div role="presentation" data-slot="option-group-label" className={cn("xs-listbox-label", className)} {...props} />;
}

export interface OptionGroupProps extends React.HTMLAttributes<HTMLDivElement> {
  /** The group's name, drawn above its rows and read as the group's name. */
  label: React.ReactNode;
  /** Props for the drawn name (dir, title). */
  labelProps?: React.HTMLAttributes<HTMLDivElement>;
}

/**
 * Rows of an OptionList under a name ("Recent", another login's folders): role="group" named by its
 * label, so a listbox owns only groups and options (axe aria-required-children) and a screen reader
 * says which group a row is in.
 */
function OptionGroup({ label, labelProps, className, children, ...props }: OptionGroupProps) {
  const id = React.useId();
  return (
    <div role="group" aria-labelledby={id} data-slot="option-group" className={className} {...props}>
      <OptionGroupLabel id={id} {...labelProps}>{label}</OptionGroupLabel>
      {children}
    </div>
  );
}

/** A rule between groups of an OptionList: drawn only (a listbox may not own a separator), so hidden from assistive tech. */
function OptionSeparator({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) {
  return <div aria-hidden="true" data-slot="option-separator" className={cn("xs-listbox-sep", className)} {...props} />;
}

export { OptionList, OptionRow, OptionGroup, OptionGroupLabel, OptionSeparator };
