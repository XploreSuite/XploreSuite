// SPDX-License-Identifier: AGPL-3.0-only
"use client";
// The suite bar's grid, after its rule (AppSwitcherPanel extras): what the page adds to the suite's
// apps, as Mountain View's own grid had them before the suite bar took it over.
//   tasks          when Tasks are an app of their own (useSuiteExtraAvailability, the rail's rule)
//   plugin pages   api.ui.setPages, each at /apps/<plugin>/<page>
//   sidebar apps   the operator's and the user's (useResolvedSidebarApps): a "tab" app opens in a
//                  new tab, the others inside the page through its own onInlineApp (registered in
//                  lib/xploresuite/top-bar-app-handlers.ts); the one open closes when chosen again
//   add app        the page's sidebar-apps dialog, when the policy lets the user add apps
// Inline apps and Add app need a page that registered its handlers; elsewhere (the console, a
// section mount) only what works without them is offered.
import * as React from "react";
import { useTranslations } from "next-intl";
import { Plus, Puzzle, iconForName } from "@/components/icons";
import type { AppSwitcherApp } from "@/components/ui/app-switcher";
import { SidebarAppIcon } from "@/components/layout/sidebar-app-icon";
import { useResolvedSidebarApps } from "@/hooks/use-resolved-sidebar-apps";
import { usePluginPages, pluginPageHref } from "@/hooks/use-plugin-pages";
import { useSuiteExtraAvailability } from "@/lib/xploresuite/suite-apps";
import { useTopBarAppHandlers } from "@/lib/xploresuite/top-bar-app-handlers";

/** A sidebar app's tile id (kept apart from the suite's app ids). */
export const sidebarAppTileId = (appId: string) => `app:${appId}`;
/** A plugin page's tile id. */
export const pluginPageTileId = (page: { pluginId: string; id: string }) => `plugin:${page.pluginId}/${page.id}`;
export const ADD_APP_TILE_ID = "add-app";

export interface SuiteExtraApps {
  extras: AppSwitcherApp[];
  /** The tile of the sidebar app open inside the page, if any (the grid marks it, not the page's app). */
  openAppTile: string | null;
  /** Closes the app open inside the page (leaving for another tile). */
  closeInlineApp: (() => void) | null;
}

export function useSuiteExtraApps(): SuiteExtraApps {
  const t = useTranslations();
  const available = useSuiteExtraAvailability();
  const pluginPages = usePluginPages();
  const sidebarApps = useResolvedSidebarApps();
  const handlers = useTopBarAppHandlers();
  const onInlineApp = handlers?.onInlineApp;
  const onCloseInlineApp = handlers?.onCloseInlineApp;
  const onManageApps = handlers?.onManageApps;
  const activeAppId = handlers?.activeAppId ?? null;

  const extras = React.useMemo(() => {
    const out: AppSwitcherApp[] = [];
    if (available.tasks) out.push({ id: "tasks", label: t("sidebar.tasks"), href: "/tasks" });
    for (const page of pluginPages) {
      const Icon = iconForName(page.icon) ?? Puzzle;
      out.push({
        id: pluginPageTileId(page),
        label: page.title,
        href: pluginPageHref(page),
        icon: <Icon className="xs-switcher-glyph" aria-hidden="true" />,
      });
    }
    for (const app of sidebarApps) {
      const open = activeAppId === app.id;
      // inside the page needs the page's handler; a tab app opens anywhere
      if (app.openMode !== "tab" && !onInlineApp) continue;
      out.push({
        id: sidebarAppTileId(app.id),
        label: app.name,
        icon: <SidebarAppIcon app={app} className="xs-switcher-glyph" />,
        onSelect: () => {
          if (open) onCloseInlineApp?.();
          else if (app.openMode === "tab") window.open(app.url, "_blank", "noopener,noreferrer");
          else onInlineApp?.(app.id, app.url, app.name);
        },
      });
    }
    if (available.addApp && onManageApps) {
      out.push({
        id: ADD_APP_TILE_ID,
        label: t("sidebar_apps.add_new"),
        icon: <Plus className="xs-switcher-glyph" aria-hidden="true" />,
        onSelect: onManageApps,
      });
    }
    return out;
  }, [available.tasks, available.addApp, pluginPages, sidebarApps, activeAppId, onInlineApp, onCloseInlineApp, onManageApps, t]);

  return {
    extras,
    openAppTile: activeAppId ? sidebarAppTileId(activeAppId) : null,
    closeInlineApp: activeAppId && onCloseInlineApp ? onCloseInlineApp : null,
  };
}
