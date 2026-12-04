// SPDX-License-Identifier: AGPL-3.0-only
"use client";
// AppRail: the column of apps on the left of wide screens (styles/shell.css .xs-rail / .xs-app; the
// mock's .rail / .app). Structure and colours come from tokens only: icons only (Calm Indigo, Crisp
// Grid), colour tiles (Friendly Rounded), labels under icons on navy (Bold Navy), labels beside
// icons (Paper & Ink). Every item is named (its label), the current app carries aria-current="page",
// and the arrow keys move along the rail (one tab stop: the current app).
import * as React from "react";
import { cn } from "@/lib/cn";
import { APP_FAMILY, APP_LABEL, AppIcon, isAppGlyph, type AppFamily, type AppId } from "./app-icons";

export interface AppRailItem {
  /** An app id (mail, calendar ...) or the id of an added app. */
  id: string;
  /** The accessible name and the visible label (labelled themes). */
  label: string;
  /** A link target; without it the item is a button (onSelect). */
  href?: string;
  /** Another glyph than the one for `id` (e.g. a plugin's icon). */
  icon?: React.ReactNode;
  /** Unread count, or "dot" for a mark without a number. Added to the accessible name by `badgeLabel`. */
  badge?: number | "dot";
  /** The colour family for colour-tile themes; defaults to the app's own (app-icons.tsx). */
  family?: AppFamily;
  /** Extra accessible description (e.g. ", update available"). */
  description?: string;
  /** Any data-* or test attributes for this item. */
  attrs?: Record<string, string | undefined>;
}

export const DEFAULT_RAIL_APPS: AppRailItem[] = (["mail", "calendar", "contacts", "files", "docs", "sheets", "slides", "admin"] as AppId[]).map(
  (id) => ({ id, label: APP_LABEL[id] }),
);

type LinkLike = React.ElementType<React.AnchorHTMLAttributes<HTMLAnchorElement> & { href: string }>;

export interface AppRailProps extends Omit<React.HTMLAttributes<HTMLElement>, "onSelect"> {
  items?: AppRailItem[];
  /** The id of the current app (aria-current="page"). */
  current?: string | null;
  /** Narrowed to icons (labelled themes) or hidden (icon themes), animated over --xs-dur-slow. */
  collapsed?: boolean;
  /** vertical: the desktop column; horizontal: the strip under the bar on a phone. */
  orientation?: "vertical" | "horizontal";
  /** Name of the navigation landmark. */
  label?: string;
  /** Called for every activation (links too); call event.preventDefault() to stop the navigation. */
  onSelect?: (id: string, event: React.MouseEvent<HTMLElement>) => void;
  /** The link element (Next's Link); default <a>. */
  linkAs?: LinkLike;
  /** "Mail, 3 unread": how a count is said; default "<label>, <n> unread". */
  badgeLabel?: (item: AppRailItem, count: number) => string;
  /** Items after a gap at the end of the rail (settings, account). */
  end?: React.ReactNode;
  /** Stretch to the full height of the parent. */
  fill?: boolean;
}

function familyOf(item: AppRailItem): AppFamily | undefined {
  if (item.family) return item.family;
  return (APP_FAMILY as Record<string, AppFamily | undefined>)[item.id];
}

/** Arrow keys move focus along the items of a list or grid (a roving tab stop); Home/End jump. */
export function useRovingFocus(orientation: "vertical" | "horizontal" | "grid", selector: string, columns = 1) {
  return React.useCallback(
    (e: React.KeyboardEvent<HTMLElement>) => {
      const items = Array.from(e.currentTarget.querySelectorAll<HTMLElement>(selector)).filter((el) => !el.hasAttribute("disabled") && el.getAttribute("aria-disabled") !== "true");
      const i = items.indexOf(document.activeElement as HTMLElement);
      if (i < 0) return;
      const rtl = getComputedStyle(e.currentTarget).direction === "rtl";
      // columns 0: as laid out (the items on the first row)
      const cols = columns > 0 ? columns : Math.max(1, items.filter((el) => el.offsetTop === items[0].offsetTop).length);
      let next = -1;
      const fwd = orientation === "vertical" ? "ArrowDown" : rtl ? "ArrowLeft" : "ArrowRight";
      const back = orientation === "vertical" ? "ArrowUp" : rtl ? "ArrowRight" : "ArrowLeft";
      if (e.key === fwd) next = (i + 1) % items.length;
      else if (e.key === back) next = (i - 1 + items.length) % items.length;
      else if (orientation === "grid" && e.key === "ArrowDown") next = Math.min(i + cols, items.length - 1);
      else if (orientation === "grid" && e.key === "ArrowUp") next = Math.max(i - cols, 0);
      else if (e.key === "Home") next = 0;
      else if (e.key === "End") next = items.length - 1;
      if (next < 0 || next === i) {
        if (next === i) e.preventDefault();
        return;
      }
      e.preventDefault();
      items[next].focus();
    },
    [orientation, selector, columns],
  );
}

export const AppRail = React.forwardRef<HTMLElement, AppRailProps>(function AppRail(
  { items = DEFAULT_RAIL_APPS, current, collapsed = false, orientation = "vertical", label = "Apps", onSelect, linkAs, badgeLabel, end, fill, className, ...rest },
  ref,
) {
  const onKeyDown = useRovingFocus(orientation, ".xs-app");
  const Link = (linkAs ?? "a") as LinkLike;
  const currentIndex = items.findIndex((it) => it.id === current);
  // The name starts with the label and the count as the badge shows it (WCAG 2.5.3): "Mail, 12 unread".
  const say = badgeLabel ?? ((it: AppRailItem, n: number) => `${it.label}, ${n > 99 ? "99+" : n} unread`);
  return (
    <nav
      ref={ref}
      aria-label={label}
      data-orientation={orientation === "horizontal" ? "horizontal" : undefined}
      data-collapsed={collapsed ? "" : undefined}
      data-fill={fill ? "" : undefined}
      className={cn("xs-rail", className)}
      onKeyDown={onKeyDown}
      {...rest}
    >
      {items.map((item, i) => {
        const isCurrent = item.id === current;
        const count = typeof item.badge === "number" && item.badge > 0 ? item.badge : 0;
        const name = (count ? say(item, count) : item.label) + (item.description ?? "");
        const common = {
          className: "xs-app",
          "data-app": item.id,
          "data-family": familyOf(item),
          "aria-current": isCurrent ? ("page" as const) : undefined,
          "aria-label": name,
          title: item.label,
          tabIndex: i === (currentIndex >= 0 ? currentIndex : 0) ? 0 : -1,
          onClick: (e: React.MouseEvent<HTMLElement>) => onSelect?.(item.id, e),
          ...item.attrs,
        };
        // The label comes first in the source, so the visible text reads "Mail 12" like the name; CSS
        // (order) still draws it after the icon.
        const body = (
          <>
            <span className="xs-app-lbl" aria-hidden="true">{item.label}</span>{" "}
            <span className="xs-app-ic">
              {item.icon ?? (isAppGlyph(item.id) ? <AppIcon app={item.id} /> : null)}
              {item.badge === "dot" ? <span className="xs-app-badge" data-dot="" aria-hidden="true" /> : count ? <span className="xs-app-badge" aria-hidden="true">{count > 99 ? "99+" : count}</span> : null}
            </span>
          </>
        );
        return item.href ? (
          <Link key={item.id} href={item.href} {...common}>{body}</Link>
        ) : (
          <button key={item.id} type="button" {...common}>{body}</button>
        );
      })}
      {end ? <div className="xs-rail-end">{end}</div> : null}
    </nav>
  );
});
