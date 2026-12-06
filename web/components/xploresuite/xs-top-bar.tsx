// SPDX-License-Identifier: AGPL-3.0-only
"use client";
// The suite's bar across the top of the web app: the library TopBar (components/ui/top-bar.tsx) in
// place of the shell's injected <xs-bar> (xs-head.tsx loads xs-shell.js with data-bar="0"; the shell
// keeps the title, theme sync, tokens and its API). Rendered first inside each IntlProvider
// ([locale], admin and setup layouts), fixed over the page's padding-top (html.xs-has-bar, from the
// root layout).
//   section   the shell's override (XploreSuiteShell.setSection -> 'xs-sectionchange'), else the
//             app the path belongs to (lib/xploresuite/current-app.ts, the shell's rule)
//   apps      the grid: DEFAULT_SWITCHER_APPS, the shell tokens' list and order, labels translated,
//             less the apps this session can't open (lib/xploresuite/suite-apps.ts, as the rail);
//             after a rule the page's extras (suite-extra-apps.tsx: Tasks, plugin pages, sidebar
//             apps, Add app). Leaving by a tile asks an editor with unsaved changes first, and closes
//             a sidebar app open inside the page.
//   mode      the product's one preference (lib/xploresuite/color-mode.ts)
//   account   the signed-in user; signed out, or while the app lock holds: brand, section and mode
//             toggle only (the shell's minimal bar), so nothing is reachable from a locked screen
//   About     the shell's facts (XsAbout) in a library Dialog, also opened by 'xs-open-about'
//             (XploreSuiteShell.openAbout() with no shell bar)
//   search    mail on a desk-wide window: an empty slot mail portals its search into
//             (lib/xploresuite/top-bar-search-slot.ts); elsewhere none
import * as React from "react";
import { useTranslations } from "next-intl";
import { TopBar, type TopBarLabels } from "@/components/ui/top-bar";
import { DEFAULT_SWITCHER_APPS } from "@/components/ui/app-switcher";
import type { AppSwitcherApp } from "@/components/ui/app-switcher";
import { Dialog } from "@/components/ui/dialog";
import { usePathname } from "@/i18n/navigation";
import { useAuthStore } from "@/stores/auth-store";
import { useUIStore } from "@/stores/ui-store";
import { getAppLockPhase, subscribeAppLockPhase } from "@/lib/app-lock/controller";
import { isAppLockedNow } from "@/lib/app-lock/state";
import { chooseColorMode, readColorMode, subscribeColorMode } from "@/lib/xploresuite/color-mode";
import { appRelativePath, suiteAppForPath } from "@/lib/xploresuite/current-app";
import { setTopBarSearchSlot } from "@/lib/xploresuite/top-bar-search-slot";
import { translateSuiteApps, useAvailableSuiteApps } from "@/lib/xploresuite/suite-apps";
import { XsAccountFooter, XsAccountSection, accountAddress, useGo } from "@/components/xploresuite/xs-account-items";
import { useSuiteExtraApps } from "@/components/xploresuite/suite-extra-apps";
import { interceptLeave } from "@/lib/leave-guard";
import { useAccountStore } from "@/stores/account-store";
import { XsAbout } from "./xs-about";
import { SuiteLink } from "./suite-link";

/** Phone below this (the app's desk breakpoint, globals.css --breakpoint-desk). */
const DESK_QUERY = "(min-width: 37.5rem)";

function subscribeDesk(cb: () => void): () => void {
  const mq = window.matchMedia?.(DESK_QUERY);
  if (!mq) return () => {};
  mq.addEventListener("change", cb);
  return () => mq.removeEventListener("change", cb);
}
const isDesk = () => window.matchMedia?.(DESK_QUERY).matches ?? true;

/** The screens that collapse their navigation through ui-store's sidebarCollapsed: mail and calendar. */
const COLLAPSIBLE_PATH = /^\/(?:$|mail(?:\/|$)|calendar(?:\/|$))/;

export function XsTopBar() {
  const t = useTranslations();
  const pathname = usePathname() || "/";

  const labels: Partial<TopBarLabels> = {
    collapse: t("top_bar.collapse"),
    expand: t("top_bar.expand"),
    home: t("top_bar.home"),
    search: t("common.search"),
    searchPlaceholder: t("command_palette.search"),
    apps: t("top_bar.apps"),
    toLight: t("top_bar.to_light"),
    toDark: t("top_bar.to_dark"),
    account: t("top_bar.account"),
    settings: t("sidebar.settings"),
    theme: t("settings.appearance.theme.label"),
    system: t("settings.appearance.theme.system"),
    light: t("settings.appearance.theme.light"),
    dark: t("settings.appearance.theme.dark"),
    about: t("top_bar.about"),
    signOut: t("sidebar.sign_out"),
  };
  const allApps: AppSwitcherApp[] = translateSuiteApps(DEFAULT_SWITCHER_APPS, t);
  // the same on the server and while hydrating (a Lite page is prerendered without its mount)
  const appPath = appRelativePath(pathname);
  const { extras, openAppTile, closeInlineApp } = useSuiteExtraApps();
  // an extra that is a place (Tasks, a plugin page) is the page's app on its own path
  const current = suiteAppForPath([...allApps, ...extras], appPath);
  // the apps this session can open, by the rule the app rail reads too (lib/xploresuite/suite-apps.ts)
  const apps = useAvailableSuiteApps(allApps, current?.id);
  const go = useGo();
  const onAppNavigate = (id: string, e: React.MouseEvent<HTMLElement>) => {
    const href = [...apps, ...extras].find((a) => a.id === id)?.href;
    // an action tile (a sidebar app, Add app) stays on the page
    if (href === undefined || e.defaultPrevented) return;
    // the grid is gone by the time the user answers, so the way out is replayed, not re-clicked
    if (!interceptLeave(e, () => { closeInlineApp?.(); go(href); })) closeInlineApp?.();
  };

  // the shell's section override (office: "Docs" ...), cleared with ""
  const [override, setOverride] = React.useState("");
  React.useEffect(() => {
    const on = (e: Event) => setOverride(String((e as CustomEvent<{ section?: string }>).detail?.section ?? ""));
    window.addEventListener("xs-sectionchange", on);
    return () => window.removeEventListener("xs-sectionchange", on);
  }, []);

  // About: from the account menu, the grid, and the shell's openAbout()
  const [aboutOpen, setAboutOpen] = React.useState(false);
  const openAbout = React.useCallback(() => setAboutOpen(true), []);
  React.useEffect(() => {
    window.addEventListener("xs-open-about", openAbout);
    return () => window.removeEventListener("xs-open-about", openAbout);
  }, [openAbout]);

  const modePreference = React.useSyncExternalStore(
    subscribeColorMode,
    () => readColorMode().pref,
    () => "system" as const,
  );

  // the app lock's own signal (what AppLockGate reads), and the lock's record before it has booted
  const locked = React.useSyncExternalStore(
    subscribeAppLockPhase,
    () => getAppLockPhase() !== "open" || isAppLockedNow(),
    () => false,
  );
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated) && !locked;
  const identity = useAuthStore((s) => s.primaryIdentity);
  const username = useAuthStore((s) => s.username);
  const logout = useAuthStore((s) => s.logout);
  // several accounts: Sign out names the one on screen, and the menu ends with signing out of all
  const activeAccountId = useAuthStore((s) => s.activeAccountId);
  const several = useAccountStore((s) => s.accounts.length > 1);
  const activeAddress = useAccountStore((s) => accountAddress(s.accounts.find((a) => a.id === activeAccountId)));
  const sidebarCollapsed = useUIStore((s) => s.sidebarCollapsed);
  const toggleSidebarCollapsed = useUIStore((s) => s.toggleSidebarCollapsed);

  const desk = React.useSyncExternalStore(subscribeDesk, isDesk, () => true);
  const mailSearch = isAuthenticated && desk && current?.id === "mail";
  const slotRef = React.useCallback((el: HTMLDivElement | null) => setTopBarSearchSlot(el), []);

  const name = identity?.name || username || "";
  const email = identity?.email || (username?.includes("@") ? username : undefined);
  // by the path, not the session: the button is there from the first paint and the logo after it
  // doesn't move when the session is restored (signed out, mail's paths lead to sign-in)
  const collapsible = desk && !locked && COLLAPSIBLE_PATH.test(appPath);

  return (
    <>
      <TopBar
        data-testid="xs-top-bar"
        data-xs-suite-bar=""
        // the one account control: a list a plugin frame asks for never covers it
        data-plugin-list-avoid=""
        section={override || current?.label || ""}
        labels={several && activeAddress ? { ...labels, signOut: t("sidebar.sign_out_of", { account: activeAddress }) } : labels}
        // the grid, Settings and the logo: full loads into the home mount from /admin and /account
        linkAs={SuiteLink}
        modePreference={modePreference}
        onModeChange={(p) => {
          chooseColorMode(p);
        }}
        search={mailSearch ? <div ref={slotRef} data-xs-top-search-slot="" /> : false}
        apps={isAuthenticated ? apps : false}
        appExtras={isAuthenticated ? extras : undefined}
        onAppNavigate={onAppNavigate}
        currentApp={openAppTile ?? current?.id ?? null}
        user={isAuthenticated && name ? { name, email } : undefined}
        settingsHref="/settings"
        onAbout={openAbout}
        onSignOut={() => {
          void logout();
        }}
        accountSection={<XsAccountSection />}
        accountFooter={<XsAccountFooter />}
        onToggleNav={collapsible ? toggleSidebarCollapsed : undefined}
        navExpanded={!sidebarCollapsed}
      />
      <Dialog isOpen={aboutOpen} onClose={() => setAboutOpen(false)} title={labels.about} size="md" testId="xs-top-about">
        <XsAbout inDialog />
      </Dialog>
    </>
  );
}
