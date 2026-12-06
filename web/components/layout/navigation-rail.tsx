"use client";

import { useState, useRef, useEffect, useLayoutEffect, useCallback } from "react";
import { createPortal } from "react-dom";
import { Mail, CalendarEvent, ListTodo, Users, Folder, Keyboard, Plus, LogOut, Search, Puzzle, Accessibility, PenSquare } from "@/components/icons";
import { openAccessibilityPanel } from "@/components/accessibility/accessibility-quick-panel";
import { AccountSwitcher } from "./account-switcher";
import { iconForName } from "@/components/icons";
import { SidebarAppIcon } from "@/components/layout/sidebar-app-icon";
import { useConfig } from "@/hooks/use-config";
import { useThemeStore } from "@/stores/theme-store";
import { usePathname, Link, useRouter } from "@/i18n/navigation";
import { useTranslations } from "next-intl";
import { useSettingsStore } from "@/stores/settings-store";
import { usePolicyStore } from "@/stores/policy-store";
import { useResolvedSidebarApps } from "@/hooks/use-resolved-sidebar-apps";
import { useAuthStore } from "@/stores/auth-store";
import { useAccountStore } from "@/stores/account-store";
import { useUpdateStore, selectHasUpdate } from "@/stores/update-store";
import { accountAvatarName, getMaxAccounts } from "@/lib/account-utils";
import { isDocumentRTL } from "@/i18n/direction";
import { cn, formatFileSize } from "@/lib/utils";
import { quotaLevel, type StorageQuota } from "@/lib/quota";
import { useContextMenu } from "@/hooks/use-context-menu";
import { ContextMenu, ContextMenuItem } from "@/components/ui/context-menu";
import { PluginSlot } from "@/components/plugins/plugin-slot";
import { LazyKeyboardShortcutsModal } from "@/components/lazy-keyboard-shortcuts-modal";
import { getPathPrefix, withBasePath } from "@/lib/browser-navigation";
import { interceptLeave } from "@/lib/leave-guard";
import { Avatar, avatarInitials } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { IconButton } from "@/components/ui/icon-button";
import { PopoverPanel } from "@/components/ui/popover";
import { Progress } from "@/components/ui/progress";
import { RailAccount, RailItemButton, RailQuota } from "@/components/ui/rail-parts";
import { Text } from "@/components/ui/text";
import { toUnicodeEmail } from "@/lib/idn";
import { usePluginPages, pluginPageHref, isPluginPageActive } from "@/hooks/use-plugin-pages";
import { NotificationBell } from "@/components/notifications/notification-center";
import { useBottomControls } from "@/hooks/use-bottom-controls";
import { useAllInboxesUnread } from "@/hooks/use-all-inboxes-unread";
import { writeRailHints, type RailHint } from "@/lib/boot-skeleton/hints";
import { usePrefetchAfterStart } from "@/hooks/use-prefetch-after-start";
import { savePendingMailto } from "@/lib/protocol-handlers/session";
import { APP_FAMILY, AppIcon, type AppId } from "@/components/ui/app-icons";
import { appBadgeMark, useSidebarAppFramesStore } from "@/stores/sidebar-app-frames-store";
import { DEFAULT_SWITCHER_APPS } from "@/components/ui/app-switcher";
import { filterSuiteApps, translateSuiteApps, useSuiteAppAvailability } from "@/lib/xploresuite/suite-apps";
import { useRegisterTopBarAppHandlers } from "@/lib/xploresuite/top-bar-app-handlers";

/** The built-in apps and Settings, as the rail and its host name them. */
export type RailItemId = 'mail' | 'calendar' | 'tasks' | 'contacts' | 'files' | 'settings';

interface NavItem {
  id: string;
  icon: typeof Mail;
  labelKey: string;
  href: string;
  hidden?: boolean;
  badge?: number;
}

/**
 * How wide a phone tab bar entry should be, or null when all of them fit at
 * the normal width. A bar that doesn't fit shows whole entries and half of
 * the next: half an entry says there is more to scroll to, a few cut-off
 * pixels only look broken.
 */
export function tabBarItemWidth(barWidth: number, count: number, minWidth = 52): number | null {
  if (!barWidth || count * minWidth <= barWidth) return null;
  const whole = Math.max(1, Math.floor(barWidth / minWidth - 0.5));
  return barWidth / (whole + 0.5);
}

interface NavigationRailProps {
  orientation?: "vertical" | "horizontal";
  collapsed?: boolean;
  className?: string;
  quota?: StorageQuota | null;
  isPushConnected?: boolean;
  onLogout?: () => void;
  onShowShortcuts?: () => void;
  onManageApps?: () => void;
  onInlineApp?: (appId: string, url: string, name: string) => void;
  onCloseInlineApp?: () => void;
  activeAppId?: string | null;
  /**
   * If provided, intercepts the rail's built-in route navigation. Return
   * `true` to prevent the underlying `<Link>` from navigating - used by the
   * Pro interface to open the route as a tab instead. The visual rail is
   * unchanged.
   */
  onNavigate?: (itemId: RailItemId) => boolean | void;
  /**
   * When `onNavigate` is in use, this controls which nav item the rail
   * highlights as active (since the URL alone no longer reflects the
   * active app).
   */
  activeItemId?: RailItemId | null;
  /**
   * The admin panel's own rail: shows the Admin entry as the current one,
   * for password admins too, who are not Stalwart admins.
   */
  adminActive?: boolean;
  /**
   * Pro shell only: renders a Search entry that opens the global search
   * palette (#641) instead of navigating anywhere.
   */
  onOpenSearch?: () => void;
  /**
   * Opens the composer from the rail's Compose button, which the rail shows
   * when Compose is set to sit there. The mail page passes it; other pages
   * leave it out, and the button goes to the mail page and opens it there.
   */
  onCompose?: () => void;
}

function StorageQuotaCircle({ quota, usagePercent }: { quota: StorageQuota; usagePercent: number }) {
  const t = useTranslations("sidebar");
  const [open, setOpen] = useState(false);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const popoverRef = useRef<HTMLDivElement>(null);
  const [popoverStyle, setPopoverStyle] = useState<React.CSSProperties>({});

  const updatePosition = useCallback(() => {
    if (!buttonRef.current) return;
    const rect = buttonRef.current.getBoundingClientRect();
    setPopoverStyle(
      isDocumentRTL()
        ? {
            position: "fixed",
            right: window.innerWidth - rect.left + 8,
            bottom: window.innerHeight - rect.bottom,
          }
        : {
            position: "fixed",
            left: rect.right + 8,
            bottom: window.innerHeight - rect.bottom,
          }
    );
  }, []);

  // Position before the first paint - the portalled popover would otherwise
  // render one frame as an unpositioned block at the end of <body>, shifting
  // the page layout for a split second.
  useLayoutEffect(() => {
    if (open) updatePosition();
  }, [open, updatePosition]);

  useEffect(() => {
    if (!open) return;
    const handleClick = (e: MouseEvent) => {
      if (
        buttonRef.current?.contains(e.target as Node) ||
        popoverRef.current?.contains(e.target as Node)
      ) return;
      setOpen(false);
    };
    const handleEscape = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      setOpen(false);
      buttonRef.current?.focus();
    };
    document.addEventListener("mousedown", handleClick);
    document.addEventListener("keydown", handleEscape);
    return () => {
      document.removeEventListener("mousedown", handleClick);
      document.removeEventListener("keydown", handleEscape);
    };
  }, [open]);

  // Usage can legitimately exceed the quota (e.g. limit lowered after the fact)
  const free = Math.max(0, quota.total - quota.used);
  const level = quotaLevel(quota);
  const tone = level === "full" ? "bad" : level === "warn" ? "warn" : "ok";

  return (
    <div className="relative">
      <RailQuota
        ref={buttonRef}
        onClick={() => setOpen(!open)}
        label={t("storage")}
        expanded={open}
        percent={usagePercent}
        level={tone}
      />

      {open && createPortal(
        <PopoverPanel ref={popoverRef} style={popoverStyle} aria-label={t("storage")} className="w-52 z-50">
          <div className="xs-rail-quota-card">
            <Text weight="semibold">{t("storage")}</Text>
            <dl>
              <dt>{t("storage_used")}</dt>
              <dd>{formatFileSize(quota.used)}</dd>
              <dt>{t("storage_free")}</dt>
              <dd>{formatFileSize(free)}</dd>
              <dt>{t("storage_total")}</dt>
              <dd>{formatFileSize(quota.total)}</dd>
            </dl>
            <Progress value={usagePercent} label={t("storage")} size="sm" tone={tone} />
            <Text size="xs" tone="muted" numeric>
              {Math.round(usagePercent)}% {t("storage_used").toLowerCase()}
            </Text>
          </div>
        </PopoverPanel>,
        document.body
      )}
    </div>
  );
}

export function NavigationRail({
  orientation = "vertical",
  collapsed = false,
  className,
  quota,
  onLogout,
  onShowShortcuts,
  onManageApps,
  onInlineApp,
  onCloseInlineApp,
  activeAppId,
  onNavigate,
  activeItemId,
  onOpenSearch,
  onCompose,
  adminActive = false,
}: NavigationRailProps) {
  const t = useTranslations("sidebar");
  const tGlobalSearch = useTranslations("global_search");
  const tRoot = useTranslations();
  // The phone tab bar: toasts sit above it.
  const tabBarRef = useBottomControls(orientation === "horizontal");
  const pathname = usePathname();
  // Not while the page starts on "/" (see the hook).
  const prefetchLinks = usePrefetchAfterStart(pathname) ? undefined : false;
  // Each app draws its own tab bar, so its scroll position starts over: bring
  // the current entry back into view when it lies past the edge of a full bar.
  const tabBarScrollRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    tabBarScrollRef.current?.querySelector('[aria-current="page"]')?.scrollIntoView?.({ block: "nearest", inline: "nearest" });
  }, [pathname]);
  const [tabBarWidth, setTabBarWidth] = useState(0);
  useEffect(() => {
    const bar = tabBarScrollRef.current;
    if (!bar || typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(() => setTabBarWidth(bar.clientWidth));
    observer.observe(bar);
    return () => observer.disconnect();
  }, [orientation]);
  const router = useRouter();
  const { appLogoLightUrl, appLogoDarkUrl } = useConfig();
  const resolvedTheme = useThemeStore((s) => s.resolvedTheme);
  const client = useAuthStore((s) => s.client);
  // Which suite apps this session can open: the rule the top bar's app grid reads too.
  const available = useSuiteAppAvailability();
  const isStalwartAdmin = available.admin;
  const showRailAccountList = useSettingsStore((s) => s.showRailAccountList);
  const showAccessibilityButton = useSettingsStore((s) => s.showAccessibilityButton);
  const simpleMode = useSettingsStore((s) => s.simpleMode);
  const mountainView = useSettingsStore((s) => s.interfaceLayout === 'mountain-view');
  // Compose at the top of the rail (Settings > Appearance > Compose button).
  // Not on the Pro shell's rail, whose panes have their own button, or the
  // admin panel's.
  const composeOnRail = useSettingsStore((s) => s.composePlacement === 'rail') && !mountainView && !onNavigate && !adminActive;
  const handleRailCompose = useCallback(() => {
    if (onCompose) {
      onCompose();
      return;
    }
    // The mail page opens a pending in-app draft when it mounts.
    savePendingMailto({ to: [], cc: [], bcc: [], subject: "", body: "", inApp: true });
    router.push("/");
  }, [onCompose, router]);
  // The page's sidebar apps open from the suite bar's grid too.
  useRegisterTopBarAppHandlers({ onInlineApp, onCloseInlineApp, onManageApps, activeAppId });
  const sidebarAppsEnabled = usePolicyStore((s) => s.isFeatureEnabled('sidebarAppsEnabled'));
  // Tasks as their own app (#1698): an entry of their own after the calendar.
  const tasksPolicyEnabled = usePolicyStore((s) => s.isFeatureEnabled('calendarTasksEnabled'));
  const enableCalendarTasks = useSettingsStore((s) => s.enableCalendarTasks);
  const showTasksApp = useSettingsStore((s) => s.showTasksApp);
  const tasksAppHidden = !available.calendar || !tasksPolicyEnabled || !enableCalendarTasks || !showTasksApp;
  // Operator-provided apps (#931) plus the user's own; the gate above only
  // removes the user's, so a pinned set still shows when custom apps are off.
  const visibleSidebarApps = useResolvedSidebarApps();
  // Pages plugins added (api.ui.setPages); listed after the built-in apps.
  const pluginPages = usePluginPages();
  // Every signed-in account's inbox, as the favicon and the tab title count
  // it (mail-6), unless Notifications says to count the open one only.
  const inboxUnread = useAllInboxesUnread();
  const hasUpdate = useUpdateStore(selectHasUpdate);
  const updateSeverity = useUpdateStore((s) => s.status?.severity);
  const startUpdatePolling = useUpdateStore((s) => s.startPolling);
  useEffect(() => { startUpdatePolling(); }, [startUpdatePolling]);
  const updateImportant = updateSeverity === 'security' || updateSeverity === 'deprecated';
  const tShell = useTranslations("shell");
  // Settings > Accessibility: the unread count as a number, as a dot, or not
  // at all. A dot keeps the count in the link's name; hidden drops it too.
  const unreadCountStyle = useSettingsStore((s) => s.unreadCountStyle);
  const badgeShown = (item: NavItem) => item.badge != null && item.badge > 0 && unreadCountStyle !== 'hidden';
  // Counts that inline apps report from their frame (xploresuite:app-badge).
  const appBadges = useSidebarAppFramesStore((s) => s.badges);
  const appMark = (appId: string) => (unreadCountStyle === 'hidden' ? null : appBadgeMark(appBadges[appId]));
  const appName = (app: { id: string; name: string }) =>
    appMark(app.id) ? tShell("name_unread", { name: app.name, count: appBadges[app.id]?.count ?? 0 }) : undefined;
  // "Mail, 3 unread": the badge itself is hidden from screen readers.
  const itemName = (item: NavItem) =>
    badgeShown(item) ? tShell("name_unread", { name: t(item.labelKey), count: item.badge ?? 0 }) : t(item.labelKey);
  // Said with the admin entry; its dot alone is not announced.
  const updateLabel = hasUpdate ? tShell(updateImportant ? "update_important" : "update_available") : null;

  // Account list for rail
  const accounts = useAccountStore((s) => s.accounts);
  // Read activeAccountId from authStore so the rail's account row matches the actually-loaded
  // session - accountStore has its own persisted copy that can drift out of sync.
  const activeAccountId = useAuthStore((s) => s.activeAccountId);
  const switchAccount = useAuthStore((s) => s.switchAccount);
  const logout = useAuthStore((s) => s.logout);
  const logoutAll = useAuthStore((s) => s.logoutAll);
  // Sign out: the app's own menu, as every ⋮ and right-click has it.
  const logoutMenu = useContextMenu<null>();
  const logoutMenuOpen = logoutMenu.contextMenu.isOpen;
  const [showShortcutsModal, setShowShortcutsModal] = useState(false);



  const navItems: NavItem[] = [
    { id: "mail", icon: Mail, labelKey: "mail", href: "/", badge: inboxUnread },
    { id: "calendar", icon: CalendarEvent, labelKey: "calendar", href: "/calendar", hidden: !available.calendar },
    { id: "tasks", icon: ListTodo, labelKey: "tasks", href: "/tasks", hidden: tasksAppHidden },
    { id: "contacts", icon: Users, labelKey: "contacts", href: "/contacts", hidden: !available.contacts },
    { id: "files", icon: Folder, labelKey: "files", href: "/files", hidden: !available.files },
  ];

  // When the host (e.g. the Pro shell) takes over navigation via `onNavigate`,
  // it tells us which item is active; otherwise we infer it from the URL.
  const isSettingsActive = onNavigate
    ? activeItemId === 'settings'
    : !activeAppId && pathname.startsWith("/settings");

  const visibleItems = navItems.filter((item) => !item.hidden);

  // The desktop rail lists the suite's apps as the top bar's app grid does: DEFAULT_SWITCHER_APPS, its
  // ids, order and names, by the same rule (lib/xploresuite/suite-apps.ts), less Settings and Account,
  // which sit at the foot. Tasks, when they are an app of their own, follow Calendar (#1698). The
  // phone tab bar keeps navItems.
  const railApps: { id: string; label: string; href: string }[] = [];
  for (const app of filterSuiteApps(
    translateSuiteApps(DEFAULT_SWITCHER_APPS, tRoot).filter((a) => a.id !== "settings" && a.id !== "account"),
    available,
    adminActive ? "admin" : null,
  )) {
    railApps.push(app);
    if (app.id === "calendar" && !tasksAppHidden) railApps.push({ id: "tasks", label: t("tasks"), href: "/tasks" });
  }
  const mailBadgeShown = inboxUnread > 0 && unreadCountStyle !== 'hidden';

  // Leave the next page load's skeleton a note of what this rail shows
  // (lib/boot-skeleton/hints.ts). Only once a session is up: before that the
  // rail is still missing the apps the server offers.
  const quotaShown = !!quota && quota.total > 0;
  useEffect(() => {
    if (!client) return;
    const items: RailHint[] = [];
    for (const item of navItems) if (item.id !== 'mail' && !item.hidden) items.push(item.id as RailHint);
    if (available.docs) items.push('docs');
    if (sidebarAppsEnabled && onManageApps) items.push('add-app');
    if (isStalwartAdmin) items.push('admin');
    if (showAccessibilityButton) items.push('a11y');
    if (quotaShown) items.push('quota');
    writeRailHints(items);
    // navItems is rebuilt every render; its inputs are listed instead.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [client, available.calendar, tasksAppHidden, available.contacts, available.files, available.docs, sidebarAppsEnabled, !!onManageApps, isStalwartAdmin, showAccessibilityButton, quotaShown]);

  const getIsActive = (href: string, itemId: string) => {
    if (activeAppId) return false;
    if (onNavigate) {
      return activeItemId === itemId;
    }
    if (href === "/") {
      // The mail app is also served at /mail/<mailbox>/<message>: Mail is the open app there too.
      return pathname === "/" || pathname === "" || pathname === "/mail" || pathname.startsWith("/mail/");
    }
    return pathname.startsWith(href);
  };

  const handleNavClick = (itemId: RailItemId) =>
    (e: React.MouseEvent) => {
      if (interceptLeave(e)) return;
      if (onNavigate) {
        const intercepted = onNavigate(itemId);
        if (intercepted !== false) {
          e.preventDefault();
        }
        return;
      }
      if (activeAppId) {
        onCloseInlineApp?.();
      }
    };

  if (orientation === "horizontal") {
    // Settings stays outside the part that scrolls: plugin pages and apps fill
    // the bar, and the last entry must not end up off screen with nothing to
    // say there is more. Sized by item count so all entries are equally wide.
    const scrollingCount = visibleItems.length + pluginPages.length
      + visibleSidebarApps.filter((app) => app.showOnMobile).length
      + (isStalwartAdmin || adminActive ? 1 : 0);
    const itemWidth = tabBarItemWidth(tabBarWidth, scrollingCount);
    return (
      // The library's app rail as the phone tab bar (styles/mail-shell.css .xs-rail[data-tabbar]):
      // the theme's surface, labels under the icons, the current app in the primary colour.
      <nav
        ref={tabBarRef}
        data-mobile-navigation=""
        data-orientation="horizontal"
        data-tabbar=""
        className={cn("xs-rail shrink-0", mountainView && "min-h-16", className)}
        role="navigation"
        aria-label={t("nav_label")}
      >
        <div
          ref={tabBarScrollRef}
          data-mobile-navigation-scroll=""
          className="xs-rail-tabscroll mobile-scroll-hidden"
          style={{
            flex: `${scrollingCount} 1 ${scrollingCount * 52}px`,
            ...(itemWidth ? { "--tab-item-width": `${itemWidth}px` } as React.CSSProperties : {}),
          }}
        >
        {visibleItems.map((item) => {
          const isActive = getIsActive(item.href, item.id);
          return (
            <Link
              prefetch={prefetchLinks}
              key={item.id}
              href={item.href}
              onClick={handleNavClick(item.id as RailItemId)}
              data-tour={`nav-${item.id}`}
              className="xs-app"
              data-app={item.id}
              aria-current={isActive ? "page" : undefined}
              aria-label={itemName(item)}
            >
              <span className="xs-app-lbl" aria-hidden="true">{t(item.labelKey)}</span>
              {" "}
              <span className="xs-app-ic">
                <AppIcon app={item.id as AppId} size="lg" />
                {badgeShown(item) && (unreadCountStyle === 'dot' ? (
                  <span aria-hidden="true" data-testid="rail-unread-dot" className="xs-app-badge" data-dot="" />
                ) : (
                  <span aria-hidden="true" className="xs-app-badge">
                    {item.badge! > 99 ? "99+" : item.badge}
                  </span>
                ))}
              </span>
            </Link>
          );
        })}

        {/* Plugin pages, after the built-in apps */}
        {pluginPages.map((page) => {
          const isActive = !activeAppId && isPluginPageActive(pathname, page);
          const PageIcon = iconForName(page.icon) ?? Puzzle;
          return (
            <Link
              prefetch={prefetchLinks}
              key={`plugin-page:${page.pluginId}:${page.id}`}
              href={pluginPageHref(page)}
              onClick={(e) => { if (interceptLeave(e)) return; if (activeAppId) onCloseInlineApp?.(); }}
              data-plugin-page-link={`${page.pluginId}/${page.id}`}
              title={page.pluginName}
              className="xs-app"
              aria-current={isActive ? "page" : undefined}
            >
              <span className="xs-app-lbl">{page.title}</span>
              {" "}
              <span className="xs-app-ic"><PageIcon className="xs-ic" data-size="lg" aria-hidden /></span>
            </Link>
          );
        })}

        {/* Custom sidebar apps (per-app mobile visibility) */}
        {visibleSidebarApps.filter((app) => app.showOnMobile).map((app) => {
          const isActive = activeAppId === app.id;
          return (
            <RailItemButton
              key={app.id}
              onClick={() => {
                if (isActive) {
                  onCloseInlineApp?.();
                } else if (app.openMode === 'tab') {
                  window.open(app.url, '_blank', 'noopener,noreferrer');
                } else {
                  onInlineApp?.(app.id, app.url, app.name);
                }
              }}
              current={isActive}
              aria-label={appName(app)}
            >
              <span className="xs-app-lbl">{app.name}</span>
              {" "}
              <span className="xs-app-ic">
                <SidebarAppIcon app={app} className="xs-ic" />
                {(() => {
                  const mark = appMark(app.id);
                  if (!mark) return null;
                  return unreadCountStyle === 'dot' || 'dot' in mark ? (
                    <span aria-hidden="true" data-testid="rail-app-dot" className="xs-app-badge" data-dot="" />
                  ) : (
                    <span aria-hidden="true" data-testid="rail-app-count" className="xs-app-badge">
                      {mark.number > 99 ? "99+" : mark.number}
                    </span>
                  );
                })()}
              </span>
            </RailItemButton>
          );
        })}

        {/* Admin (Stalwart admins) - hard nav because /admin lives outside the [locale] tree */}
        {(isStalwartAdmin || adminActive) && (
          <a
            href={`${getPathPrefix()}/admin`}
            className="xs-app"
            data-app="admin"
            aria-current={adminActive ? "page" : undefined}
          >
            <span className="xs-app-lbl">{t("admin") || "Admin"}</span>
            {" "}
            <span className="xs-app-ic">
              <AppIcon app="admin" size="lg" />
              {hasUpdate && (
                <span className="xs-app-badge" data-dot="" data-tone={updateImportant ? undefined : "warn"} aria-hidden="true" />
              )}
            </span>
            {updateLabel && <span className="sr-only">{`, ${updateLabel}`}</span>}
          </a>
        )}

        </div>

        {/* Settings */}
        <Link
          prefetch={prefetchLinks}
          href="/settings"
          onClick={handleNavClick('settings')}
          data-tour="nav-settings"
          className="xs-app flex-none basis-[52px]"
          data-app="settings"
          aria-current={isSettingsActive ? "page" : undefined}
        >
          <span className="xs-app-lbl">{t("settings")}</span>
          {" "}
          <span className="xs-app-ic"><AppIcon app="settings" size="lg" /></span>
        </Link>
      </nav>
    );
  }

  const quotaUsagePercent = quota && quota.total > 0 ? Math.min((quota.used / quota.total) * 100, 100) : 0;

  return (
    <div
      // The whole column, logo included: on macOS it makes room for the traffic
      // lights at its top (app/globals.css).
      data-window-rail=""
      data-xs-rail-root=""
      data-collapsed={collapsed ? "" : undefined}
      className={cn(
        // On a short window (a phone on its side) the whole rail scrolls: the
        // pinned group at the bottom left the apps room for two icons.
        // The apps' column spans the rail (xs-layout.css pads it): an item's fill and hover take the
        // rail's width less its inset, as the theme's rail does (Bold Navy's labelled pills).
        "flex flex-col h-full scroll-hidden [@media(max-height:32rem)]:overflow-y-auto",
        className
      )}
    >
      {(() => {
        const logoUrl = withBasePath(resolvedTheme === 'dark' ? (appLogoDarkUrl || appLogoLightUrl) : (appLogoLightUrl || appLogoDarkUrl));
        return logoUrl ? (
          <div data-xs-rail-logo="" className="flex items-center justify-center py-3 px-1">
            <img
              src={logoUrl}
              alt=""
              className="w-8 h-8 object-contain"
            />
          </div>
        ) : null;
      })()}

      <nav
        className={cn(
          "flex flex-col flex-1 min-h-0 overflow-y-auto scroll-hidden [@media(max-height:32rem)]:flex-none [@media(max-height:32rem)]:overflow-visible",
          collapsed ? "items-center gap-1 py-3 px-1" : "gap-0.5 py-2 px-2",
        )}
        role="navigation"
        aria-label={t("nav_label")}
      >
        {composeOnRail && (
          <>
            <Button
              variant="primary"
              size="lg"
              onClick={handleRailCompose}
              data-rail-compose=""
              data-tour="compose-button"
              className={cn("shrink-0", collapsed ? "justify-center w-10 px-0" : "justify-start")}
              aria-label={t("compose")}
              title={t("compose_hint")}
              leadingIcon={<PenSquare className="xs-ic" />}
            >
              {!collapsed && <span className="truncate">{t("compose")}</span>}
            </Button>
            <div aria-hidden="true" className="xs-rail-sep" />
          </>
        )}
        {onOpenSearch && (
          <RailItemButton
            onClick={onOpenSearch}
            data-tour="nav-search"
            aria-label={tGlobalSearch("title")}
            title={collapsed ? tGlobalSearch("title") : undefined}
          >
            <span className="xs-app-lbl" aria-hidden="true">{tGlobalSearch("title")}</span>
            {" "}
            <span className="xs-app-ic"><Search className="xs-ic" aria-hidden /></span>
          </RailItemButton>
        )}
        {railApps.map((app) => {
          const glyph = app.id as AppId;
          const name = app.id === "mail" && mailBadgeShown ? tShell("name_unread", { name: app.label, count: inboxUnread }) : app.label;
          const label = <span data-xs-rail-label="" aria-hidden="true" className="xs-app-lbl">{app.label}</span>;
          if (app.id === "admin") {
            // A hard navigation: /admin lives outside the [locale] tree.
            return (
              <a
                key="admin"
                href={`${getPathPrefix()}/admin`}
                data-tour="nav-admin"
                data-xs-rail-item=""
                data-xs-app="admin"
                data-active={adminActive ? "" : undefined}
                data-family={APP_FAMILY.admin}
                className="xs-app"
                title={collapsed ? app.label : undefined}
                aria-label={updateLabel ? `${app.label}, ${updateLabel}` : app.label}
                aria-current={adminActive ? "page" : undefined}
              >
                {label}
                {" "}
                <span className="xs-app-ic">
                  <AppIcon app="admin" />
                  {hasUpdate && <span className="xs-app-badge" data-dot="" data-tone={updateImportant ? undefined : "warn"} aria-hidden="true" />}
                </span>
              </a>
            );
          }
          // Docs, Sheets and Slides are views of Files (/files?office=...): like the grid, never
          // the current app; Files is, there.
          const office = app.href.includes("?");
          const isActive = !office && getIsActive(app.href, app.id);
          return (
            <Link
              prefetch={prefetchLinks}
              key={app.id}
              href={app.href}
              onClick={office
                ? (e) => { if (interceptLeave(e)) return; if (activeAppId) onCloseInlineApp?.(); }
                : handleNavClick(app.id as RailItemId)}
              data-tour={`nav-${app.id}`}
              // XploreSuite: the component library's app rail item (components/ui/styles/shell.css .xs-app:
              // the theme's colours, active fill or bar, colour tiles, labels; one app icon set).
              data-xs-rail-item=""
              data-xs-app={app.id}
              data-active={isActive ? "" : undefined}
              data-family={APP_FAMILY[glyph]}
              className="xs-app"
              aria-current={isActive ? "page" : undefined}
              aria-label={name}
              title={collapsed ? app.label : undefined}
            >
              {label}
              {" "}
              <span className="xs-app-ic">
                <AppIcon app={glyph} />
                {app.id === "mail" && mailBadgeShown && (unreadCountStyle === 'dot' ? (
                  <span aria-hidden="true" data-testid="rail-unread-dot" className="xs-app-badge" data-dot="" />
                ) : (
                  <span aria-hidden="true" className="xs-app-badge">
                    {inboxUnread > 99 ? "99+" : inboxUnread}
                  </span>
                ))}
              </span>
            </Link>
          );
        })}

        {/* Plugin pages, after the built-in apps */}
        {pluginPages.map((page) => {
          const isActive = !activeAppId && isPluginPageActive(pathname, page);
          const PageIcon = iconForName(page.icon) ?? Puzzle;
          return (
            <Link
              prefetch={prefetchLinks}
              key={`plugin-page:${page.pluginId}:${page.id}`}
              href={pluginPageHref(page)}
              onClick={(e) => { if (interceptLeave(e)) return; if (activeAppId) onCloseInlineApp?.(); }}
              data-plugin-page-link={`${page.pluginId}/${page.id}`}
              className="xs-app"
              aria-current={isActive ? "page" : undefined}
              aria-label={collapsed ? page.title : undefined}
              title={collapsed ? `${page.title} (${page.pluginName})` : page.pluginName}
            >
              <span className="xs-app-lbl" aria-hidden={collapsed ? true : undefined}>{page.title}</span>
              {" "}
              <span className="xs-app-ic"><PageIcon className="xs-ic" aria-hidden /></span>
            </Link>
          );
        })}

        {/* Custom sidebar apps */}
        {visibleSidebarApps.length > 0 && (
          <div aria-hidden="true" className="xs-rail-sep" />
        )}
        {visibleSidebarApps.map((app) => {
          const isActive = activeAppId === app.id;
          return (
            <RailItemButton
              key={app.id}
              onClick={() => {
                if (isActive) {
                  onCloseInlineApp?.();
                } else if (app.openMode === 'tab') {
                  window.open(app.url, '_blank', 'noopener,noreferrer');
                } else {
                  onInlineApp?.(app.id, app.url, app.name);
                }
              }}
              current={isActive}
              title={collapsed ? app.name : undefined}
              aria-label={appName(app)}
            >
              <span className="xs-app-lbl" aria-hidden="true">{app.name}</span>
              {" "}
              <span className="xs-app-ic">
                <SidebarAppIcon app={app} className="xs-ic" />
                {(() => {
                  const mark = appMark(app.id);
                  if (!mark) return null;
                  return unreadCountStyle === 'dot' || 'dot' in mark ? (
                    <span aria-hidden="true" data-testid="rail-app-dot" className="xs-app-badge" data-dot="" />
                  ) : (
                    <span aria-hidden="true" data-testid="rail-app-count" className="xs-app-badge">
                      {mark.number > 99 ? "99+" : mark.number}
                    </span>
                  );
                })()}
              </span>
            </RailItemButton>
          );
        })}

        {/* Manage apps button */}
        {sidebarAppsEnabled && onManageApps && (
          <RailItemButton
            onClick={onManageApps}
            aria-label={t("add_app")}
            title={collapsed ? t("add_app") : undefined}
          >
            <span className="xs-app-lbl" aria-hidden="true">{t("add_app")}</span>
            {" "}
            <span className="xs-app-ic"><Plus className="xs-ic" aria-hidden /></span>
          </RailItemButton>
        )}
      </nav>

      <PluginSlot name="navigation-rail-bottom" />

      {/* Footer (Admin is listed with the apps): Settings + Help + Storage Quota + Sign Out + Push Status */}
      <div className="mt-auto flex flex-col items-center gap-2 pb-3 px-1 w-full">
        <NotificationBell placement="side" />

        {showAccessibilityButton && (
          <RailItemButton
            onClick={openAccessibilityPanel}
            data-testid="rail-accessibility"
            aria-label={t("accessibility")}
            title={t("accessibility")}
            aria-keyshortcuts="Alt+Shift+A"
          >
            <span className="xs-app-lbl" aria-hidden="true">{t("accessibility")}</span>
            {" "}
            <span className="xs-app-ic"><Accessibility className="xs-ic" /></span>
          </RailItemButton>
        )}

        <Link

          prefetch={prefetchLinks}
          href="/settings"
          onClick={handleNavClick('settings')}
          data-tour="nav-settings"
          className="xs-app"
          data-xs-app="settings"
          data-family={APP_FAMILY.settings}
          title={t("settings")}
          aria-label={t("settings")}
          aria-current={isSettingsActive ? "page" : undefined}
        >
          <span className="xs-app-lbl" aria-hidden="true">{t("settings")}</span>
          {" "}
          <span className="xs-app-ic"><AppIcon app="settings" /></span>
        </Link>

        <div aria-hidden="true" className="xs-rail-sep w-8" />

        {onShowShortcuts && (
          <RailItemButton
            onClick={onShowShortcuts}
            data-tour="nav-shortcuts"
            aria-label={t("keyboard_shortcuts")}
            title={t("keyboard_shortcuts")}
          >
            <span className="xs-app-lbl" aria-hidden="true">{t("rail_shortcuts")}</span>
            {" "}
            <span className="xs-app-ic"><Keyboard className="xs-ic" /></span>
          </RailItemButton>
        )}
        {!onShowShortcuts && (
          <>
            <RailItemButton
              onClick={() => setShowShortcutsModal(true)}
              data-tour="nav-shortcuts"
              aria-label={t("keyboard_shortcuts")}
              title={t("keyboard_shortcuts")}
            >
              <span className="xs-app-lbl" aria-hidden="true">{t("rail_shortcuts")}</span>
              {" "}
              <span className="xs-app-ic"><Keyboard className="xs-ic" /></span>
            </RailItemButton>
            <LazyKeyboardShortcutsModal
              isOpen={showShortcutsModal}
              onClose={() => setShowShortcutsModal(false)}
            />
          </>
        )}

        {quota && quota.total > 0 && (
          <div data-tour="storage-quota">
            <StorageQuotaCircle quota={quota} usagePercent={quotaUsagePercent} />
          </div>
        )}

        {onLogout && showRailAccountList && !simpleMode && accounts.length > 0 && (
          <>
            <div aria-hidden="true" className="xs-rail-sep w-8" />

            {/* Account circles */}
            <div className="flex flex-col items-center gap-3">
            {accounts.map((account) => {
              const isActive = account.id === activeAccountId;
              return (
                <RailAccount
                  key={account.id}
                  onClick={() => {
                    if (!isActive) switchAccount(account.id);
                  }}
                  current={isActive}
                  title={`${toUnicodeEmail(account.displayName || account.label)} (${toUnicodeEmail(account.email || account.username)})`}
                  name={toUnicodeEmail(account.displayName || account.label)}
                  initials={avatarInitials(accountAvatarName(account, accounts), account.email || account.username)}
                >
                  <Avatar
                    name={accountAvatarName(account, accounts)}
                    email={account.email || account.username}
                    size="sm"
                    disableFavicon
                    fallbackColor={account.avatarColor}
                  />
                </RailAccount>
              );
            })}
            {accounts.length < getMaxAccounts() && (
              <RailAccount
                add
                onClick={() => router.push(`/login?mode=add-account` as never)}
                title={t("add_account")}
                aria-label={t("add_account")}
              >
                <Plus className="xs-ic" data-size="xs" />
              </RailAccount>
            )}
            </div>

            {/* Sign out, with a menu */}
            <IconButton
              size="icon"
              surface="rail"
              onClick={(ev) => (logoutMenuOpen ? logoutMenu.closeContextMenu() : logoutMenu.openContextMenuFrom(ev.currentTarget, null, "start"))}
              label={t("sign_out")}
              aria-expanded={logoutMenuOpen}
              aria-haspopup="menu"
            >
              <LogOut className="xs-ic" data-size="sm" />
            </IconButton>
            <ContextMenu
              ref={logoutMenu.menuRef}
              isOpen={logoutMenuOpen}
              position={logoutMenu.contextMenu.position}
              onClose={logoutMenu.closeContextMenu}
              label={t("sign_out")}
            >
              <ContextMenuItem icon={LogOut} label={t("sign_out")} onClick={() => { logoutMenu.closeContextMenu(); logout(); }} />
              {accounts.length > 1 && (
                <ContextMenuItem icon={LogOut} label={t("sign_out_all")} onClick={() => { logoutMenu.closeContextMenu(); logoutAll(); }} />
              )}
            </ContextMenu>
          </>
        )}

        {onLogout && !showRailAccountList && (
          <AccountSwitcher variant="rail" />
        )}
      </div>
    </div>
  );
}
