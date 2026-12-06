// SPDX-License-Identifier: AGPL-3.0-only
"use client";
// AppSwitcher: the app grid behind the top bar's grid button (styles/shell.css .xs-switcher). The
// panel sits on the popover surface (--xs-c-surface, --xs-c-ctrl-soft border, --xs-r-card,
// --xs-shadow-pop); each app is its glyph from app-icons.tsx in the theme's tile treatment (plain
// outline, or a tile in the app's colour where the theme has colour tiles) and its name. The footer
// carries the product name and "About & licences". The shared bar of the other parts (admin, office,
// account: brand/shell/xs-shell.js) draws the same panel from the same tokens.
import * as React from "react";
import { cn } from "@/lib/cn";
import { Popover, PopoverContent, PopoverTrigger } from "./popover";
import { APP_FAMILY, APP_LABEL, AppIcon, isAppGlyph, type AppFamily, type AppId } from "./app-icons";
import { useRovingFocus } from "./app-rail";

export interface AppSwitcherApp {
  id: string;
  label: string;
  /** Where the tile goes. Without it the tile is a button that runs onSelect. */
  href?: string;
  /** Instead of following href (an app opened inside the page, a dialog). */
  onSelect?: () => void;
  icon?: React.ReactNode;
  family?: AppFamily;
}

/** A tile that is a place (it has an href). */
export type AppSwitcherPlace = AppSwitcherApp & { href: string };

/** Every app of the suite, Settings (the app-neutral global settings) last. Hrefs are the web app's routes. */
export const DEFAULT_SWITCHER_APPS: AppSwitcherPlace[] = (
  [
    ["mail", "/"],
    ["calendar", "/calendar"],
    ["contacts", "/contacts"],
    ["files", "/files"],
    ["docs", "/files?office=docs"],
    ["sheets", "/files?office=sheets"],
    ["slides", "/files?office=slides"],
    ["account", "/account"],
    ["admin", "/admin"],
    ["settings", "/settings"],
  ] as [AppId, string][]
).map(([id, href]) => ({ id, label: APP_LABEL[id], href }));

type LinkLike = React.ElementType<React.AnchorHTMLAttributes<HTMLAnchorElement> & { href: string }>;

export interface AppSwitcherPanelProps extends React.HTMLAttributes<HTMLDivElement> {
  apps?: AppSwitcherApp[];
  /** The page's own additions (Tasks, plugin pages, custom apps, "Add app"), after a rule. */
  extras?: AppSwitcherApp[];
  current?: string | null;
  /** The footer's link; without it the footer shows the name only. */
  onAbout?: () => void;
  aboutLabel?: string;
  /** Name of the list ("Apps"). */
  label?: string;
  linkAs?: LinkLike;
  /** Called when an app is chosen (the popover closes). */
  onNavigate?: (id: string, event: React.MouseEvent<HTMLElement>) => void;
  /** Play the theme's menu entrance. */
  animate?: boolean;
}

/** The panel itself (also drawn inline by the gallery). */
export const AppSwitcherPanel = React.forwardRef<HTMLDivElement, AppSwitcherPanelProps>(function AppSwitcherPanel(
  { apps = DEFAULT_SWITCHER_APPS, extras, current, onAbout, aboutLabel = "About & licences", label = "Apps", linkAs, onNavigate, animate, className, ...rest },
  ref,
) {
  const Link = (linkAs ?? "a") as LinkLike;
  const onKeyDown = useRovingFocus("grid", ".xs-switcher-app", 0);
  const tile = (app: AppSwitcherApp) => {
    const common = {
      className: "xs-switcher-app",
      "data-app": app.id,
      "data-family": app.family ?? (APP_FAMILY as Record<string, AppFamily | undefined>)[app.id],
      "aria-current": app.id === current ? ("page" as const) : undefined,
    };
    const face = (
      <>
        <span className="xs-app-ic">{app.icon ?? (isAppGlyph(app.id) ? <AppIcon app={app.id} size="xl" /> : null)}</span>
        {app.label}
      </>
    );
    return (
      <li key={app.id}>
        {app.href !== undefined ? (
          <Link
            {...common}
            href={app.href}
            onClick={(e: React.MouseEvent<HTMLAnchorElement>) => {
              if (app.onSelect) {
                e.preventDefault();
                app.onSelect();
              }
              onNavigate?.(app.id, e);
            }}
          >
            {face}
          </Link>
        ) : (
          <button
            {...common}
            type="button"
            onClick={(e) => {
              app.onSelect?.();
              onNavigate?.(app.id, e);
            }}
          >
            {face}
          </button>
        )}
      </li>
    );
  };
  return (
    <div ref={ref} className={cn("xs-switcher", className)} data-animate={animate ? "" : undefined} {...rest}>
      <nav aria-label={label}>
        <ul className="xs-switcher-grid" onKeyDown={onKeyDown}>
          {apps.map(tile)}
          {extras && extras.length > 0 ? (
            <>
              <li role="separator" className="xs-switcher-sep" />
              {extras.map(tile)}
            </>
          ) : null}
        </ul>
      </nav>
      <div className="xs-switcher-foot">
        <span className="xs-wm"><b>Xplore</b>Suite</span>
        {onAbout ? <button type="button" onClick={onAbout}>{aboutLabel}</button> : null}
      </div>
    </div>
  );
});

export interface AppSwitcherProps extends Omit<AppSwitcherPanelProps, "animate"> {
  /** The trigger (the top bar's grid button). */
  children: React.ReactElement;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
}

/** The trigger + popover. Focus moves to the current app (else the first) on open and back to the trigger on close. */
export function AppSwitcher({ children, open, onOpenChange, onNavigate, onAbout, ...panel }: AppSwitcherProps) {
  const [uOpen, setUOpen] = React.useState(false);
  const isOpen = open ?? uOpen;
  const setOpen = (v: boolean) => {
    if (open === undefined) setUOpen(v);
    onOpenChange?.(v);
  };
  return (
    <Popover open={isOpen} onOpenChange={setOpen}>
      <PopoverTrigger asChild>{children}</PopoverTrigger>
      <PopoverContent
        align="end"
        sideOffset={6}
        // the panel is the whole surface: no second frame from the popover
        className="xs-switcher-pop w-auto border-0 bg-transparent p-0 shadow-none"
        onOpenAutoFocus={(e) => {
          e.preventDefault();
          const root = e.currentTarget as HTMLElement | null;
          const target = root?.querySelector<HTMLElement>('.xs-switcher-app[aria-current]') ?? root?.querySelector<HTMLElement>(".xs-switcher-app");
          target?.focus();
        }}
      >
        <AppSwitcherPanel
          {...panel}
          animate
          onNavigate={(id, e) => {
            onNavigate?.(id, e);
            setOpen(false);
          }}
          onAbout={
            onAbout
              ? () => {
                  setOpen(false);
                  onAbout();
                }
              : undefined
          }
        />
      </PopoverContent>
    </Popover>
  );
}
