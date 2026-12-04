// SPDX-License-Identifier: AGPL-3.0-only
// THE app icon set of XploreSuite: every place that draws an app (the app rail, the app switcher,
// the shared bar's app grid in brand/shell/xs-shell.js, the account menu, favicons per app) uses
// these glyphs. Source: brand/style-options/src/build.mjs `icons` (mail ... admin, grid); account
// and settings drawn on the same grid. 24x24 grid, outline only, round caps and joins, stroke in
// currentColor at the theme's weight (--xs-stroke, through .xs-ic in styles/base.css).
//
// Each app also belongs to one colour family (APP_FAMILY). Themes with colour tiles (Friendly
// Rounded: --xs-c-app-<family>, -tint, --xs-c-app-on) paint the tile in it; every other theme
// leaves those tokens unset, so the tile falls back to a plain outline icon (styles/shell.css).
import * as React from "react";
import { cn } from "@/lib/cn";

/** Path data of each glyph (inner SVG markup on a 24x24 viewBox). brand/shell/xs-shell.js keeps a copy. */
export const APP_GLYPHS = {
  mail: '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="M3 7l9 6 9-6"/>',
  calendar: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4"/>',
  contacts: '<circle cx="12" cy="8" r="4"/><path d="M4 21c0-4 4-6 8-6s8 2 8 6"/>',
  tasks: '<rect x="4" y="4" width="16" height="16" rx="2"/><path d="M8.5 12l2.5 2.5 4.5-5"/>',
  files: '<path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/>',
  docs: '<path d="M6 3h8l4 4v14H6z"/><path d="M14 3v4h4M9 12h6M9 16h6"/>',
  sheets: '<rect x="4" y="4" width="16" height="16" rx="2"/><path d="M4 10h16M4 15h16M10 4v16"/>',
  slides: '<rect x="3" y="4" width="18" height="12" rx="2"/><path d="M12 16v4M8 20h8"/>',
  admin: '<path d="M12 3l8 3v6c0 4.5-3.4 8-8 9-4.6-1-8-4.5-8-9V6z"/><path d="M9 12l2 2 4-4"/>',
  account: '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="10" r="3"/><path d="M6.6 18.4c1.2-2 3.1-3 5.4-3s4.2 1 5.4 3"/>',
  settings:
    '<path d="M10.3 4.3c.4-1.8 3-1.8 3.4 0a1.7 1.7 0 0 0 2.6 1.1c1.5-.9 3.3.8 2.4 2.4a1.7 1.7 0 0 0 1 2.5c1.8.4 1.8 3 0 3.4a1.7 1.7 0 0 0-1 2.6c.9 1.5-.9 3.3-2.4 2.4a1.7 1.7 0 0 0-2.6 1c-.4 1.8-3 1.8-3.4 0a1.7 1.7 0 0 0-2.6-1c-1.5.9-3.3-.9-2.4-2.4a1.7 1.7 0 0 0-1-2.6c-1.8-.4-1.8-3 0-3.4a1.7 1.7 0 0 0 1-2.5c-.9-1.6.9-3.3 2.4-2.4a1.7 1.7 0 0 0 2.6-1.1z"/><circle cx="12" cy="12" r="3"/>',
  grid: '<circle cx="5" cy="5" r="1.5"/><circle cx="12" cy="5" r="1.5"/><circle cx="19" cy="5" r="1.5"/><circle cx="5" cy="12" r="1.5"/><circle cx="12" cy="12" r="1.5"/><circle cx="19" cy="12" r="1.5"/><circle cx="5" cy="19" r="1.5"/><circle cx="12" cy="19" r="1.5"/><circle cx="19" cy="19" r="1.5"/>',
} as const;

export type AppGlyph = keyof typeof APP_GLYPHS;
/** The apps of the suite (the rail and the switcher list them in this order). */
export type AppId = "mail" | "calendar" | "contacts" | "tasks" | "files" | "docs" | "sheets" | "slides" | "admin" | "account" | "settings";
/** The colour family of an app tile (--xs-c-app-<family>): one mapping, from the style page. */
export type AppFamily = "saffron" | "green" | "indigo" | "red" | "admin";

export const APP_FAMILY: Record<AppId, AppFamily> = {
  mail: "saffron",
  calendar: "green",
  contacts: "green",
  tasks: "green",
  files: "indigo",
  docs: "indigo",
  sheets: "red",
  slides: "red",
  admin: "admin",
  account: "admin",
  settings: "admin",
};

/** English names (the consumer passes translated labels where it has them). */
export const APP_LABEL: Record<AppId, string> = {
  mail: "Mail",
  calendar: "Calendar",
  contacts: "Contacts",
  tasks: "Tasks",
  files: "Files",
  docs: "Docs",
  sheets: "Sheets",
  slides: "Slides",
  admin: "Admin",
  account: "Account",
  settings: "Settings",
};

export function isAppGlyph(v: unknown): v is AppGlyph {
  return typeof v === "string" && Object.prototype.hasOwnProperty.call(APP_GLYPHS, v);
}

export interface AppIconProps extends Omit<React.SVGProps<SVGSVGElement>, "dangerouslySetInnerHTML" | "children"> {
  /** Which glyph (an app id, or "grid" for the app switcher button). */
  app: AppGlyph;
  /** sm 16, md 18 (default), lg 20, xl 22 (switcher tiles). */
  size?: "sm" | "md" | "lg" | "xl";
  /** Accessible name; without it the glyph is decorative (aria-hidden). */
  title?: string;
}

/** One app glyph as an inline SVG, in the theme's outline style (.xs-ic). */
export const AppIcon = React.forwardRef<SVGSVGElement, AppIconProps>(({ app, size = "md", title, className, ...props }, ref) => {
  const label = title ? { role: "img", "aria-label": title } : { "aria-hidden": true as const };
  return (
    <svg
      ref={ref}
      viewBox="0 0 24 24"
      focusable="false"
      data-size={size === "md" ? undefined : size}
      data-app-glyph={app}
      className={cn("xs-ic", className)}
      {...label}
      {...props}
      dangerouslySetInnerHTML={{ __html: APP_GLYPHS[app] }}
    />
  );
});
AppIcon.displayName = "AppIcon";
