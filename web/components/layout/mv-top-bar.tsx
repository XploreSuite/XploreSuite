"use client";

import { useEffect } from "react";
import { Keyboard, Settings, Shield, SlidersHorizontal } from "@/components/icons";
import { useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import { useRegisterTopBarAppHandlers } from "@/lib/xploresuite/top-bar-app-handlers";
import { getPathPrefix } from "@/lib/browser-navigation";
import { useStalwartAdmin } from "@/hooks/use-stalwart-admin";
import { useUpdateStore, selectHasUpdate } from "@/stores/update-store";
import { cn } from "@/lib/utils";
import { interceptLeave } from "@/lib/leave-guard";
import { openKeyboardShortcuts } from "@/lib/app-commands";
import { SearchBox, type ContactSearchField } from "@/components/search/search-box";
import { PluginActions } from "@/components/plugins/plugin-actions";
import { NotificationBell } from "@/components/notifications/notification-center";
import type { ContactSuggestion } from "@/lib/search-suggestions";

/** The top bar is not about any one item: plugin clicks carry no context. */
const TOP_BAR_CONTEXT: Record<string, unknown> = {};

/** Mail search, which only the mail surface puts into the bar. */
interface MvTopBarSearch {
  query: string;
  onQueryChange: (value: string) => void;
  onSubmit: (query: string) => void;
  onClear: () => void;
  onSelectContact: (contact: ContactSuggestion, field: ContactSearchField) => void;
  /** Opens the advanced-filter panel that lives under the message list. */
  onToggleFilters: () => void;
  filtersOpen: boolean;
  activeFilterCount: number;
  disabled?: boolean;
  /**
   * Receives the node under the search field that the advanced-filter panel is
   * portalled into, so the panel drops from the field itself; without this
   * the panel would stay behind in the message-list column, two bars away from
   * the button that opens it.
   */
  onFilterAnchorChange?: (node: HTMLDivElement | null) => void;
}

interface MvTopBarProps {
  /**
   * The mail search field. Other surfaces leave it out and keep their own
   * search where it was.
   */
  search?: MvTopBarSearch;
  onShowShortcuts?: () => void;
  /** The page's sidebar apps, for the suite bar's grid (registered while mounted). */
  onManageApps?: () => void;
  onInlineApp?: (appId: string, url: string, name: string) => void;
  onCloseInlineApp?: () => void;
  activeAppId?: string | null;
}

/**
 * Mountain View's own row under the suite bar (components/xploresuite/xs-top-bar.tsx): the mail
 * search field and the tools (notifications, shortcuts, admin, settings). The menu button, the
 * brand, the app grid and the account avatar are the suite bar's, so they are not repeated here;
 * the page's sidebar-app handlers go to the suite bar's grid (lib/xploresuite/top-bar-app-handlers.ts).
 * It only renders on
 * desktop under `interfaceLayout === 'mountain-view'` (see
 * useMountainViewShell), on every surface, in place of the left rail; the
 * default layout keeps search inside the list column and navigation in the
 * left rail, and neither of those is touched here.
 */
export function MvTopBar({
  search,
  onShowShortcuts,
  onManageApps,
  onInlineApp,
  onCloseInlineApp,
  activeAppId,
}: MvTopBarProps) {
  const t = useTranslations("sidebar");
  const tSearch = useTranslations("advanced_search");
  const tShell = useTranslations("shell");
  // Every app gets the same cluster: shortcuts work from Calendar, Contacts,
  // Files and Settings too, not only from mail.
  const showShortcuts = onShowShortcuts ?? openKeyboardShortcuts;

  useRegisterTopBarAppHandlers({ onInlineApp, onCloseInlineApp, onManageApps, activeAppId });
  const isStalwartAdmin = useStalwartAdmin();
  const hasUpdate = useUpdateStore(selectHasUpdate);
  // The navigation rail starts the update check, and this bar replaces it on
  // desktop; without this the admin shield's update dot never lights up.
  const startUpdatePolling = useUpdateStore((s) => s.startPolling);
  useEffect(() => { startUpdatePolling(); }, [startUpdatePolling]);
  const updateSeverity = useUpdateStore((s) => s.status?.severity);
  const updateImportant = updateSeverity === "security" || updateSeverity === "deprecated";

  return (
    <header
      className="mv-topbar flex items-center h-16 gap-2 ps-1 pe-4 shrink-0 bg-[var(--mv-canvas)]"
      data-mv-topbar=""
      data-plugin-list-avoid=""
    >
      {/* The sidebar's column: the search starts where the list does, as it did
          after the brand block (menu button and brand are the suite bar's now). */}
      <div aria-hidden="true" className="shrink-0 w-[var(--mv-rail-peek-w)]" />

      {/* Search: left-anchored and capped, not centred. It takes the free width
          before the spacer gets any; shared equally, it stayed half as wide as
          it could be, which at large text left no room for its own icons. */}
      {search && (
        <div className="mv-topbar-search relative flex items-center gap-1 flex-1 grow-[9999] min-w-0 max-w-[720px]">
          <SearchBox
            value={search.query}
            onChange={search.onQueryChange}
            onSubmit={search.onSubmit}
            onClear={search.onClear}
            onSelectContact={search.onSelectContact}
            disabled={search.disabled}
            placeholder={t("search_placeholder")}
          />
          <button
            type="button"
            onClick={search.onToggleFilters}
            disabled={search.disabled}
            // Inside the field's trailing end, next to the typed query.
            className={cn(
              "absolute end-1 top-1/2 -translate-y-1/2 z-10 grid place-items-center w-10 h-10 rounded-full transition-colors",
              search.disabled && "opacity-50 cursor-not-allowed",
              search.filtersOpen || search.activeFilterCount > 0
                ? "bg-primary/10 text-primary"
                : "text-muted-foreground hover:bg-muted hover:text-foreground"
            )}
            title={tSearch("toggle_filters")}
            aria-label={tSearch("toggle_filters")}
          >
            <SlidersHorizontal className="w-5 h-5" />
            {!search.filtersOpen && search.activeFilterCount > 0 && (
              <span className="absolute top-1.5 end-1.5 grid place-items-center w-4 h-4 text-[0.625rem] font-bold rounded-full bg-primary text-primary-foreground">
                {search.activeFilterCount}
              </span>
            )}
          </button>

          {/* Anchor for the advanced-filter panel: the search field's own box,
              filter button included, so the panel shares the field's edges. It
              only marks the spot; the panel itself is drawn at the end of <body>. */}
          <div
            ref={search.onFilterAnchorChange}
            aria-hidden
            data-mv-filter-anchor=""
            className="pointer-events-none absolute start-0 end-0 top-full h-0"
          />
        </div>
      )}

      {/* Plugin buttons (top-bar-actions), next to the search field */}
      <PluginActions surface="top-bar-actions" context={TOP_BAR_CONTEXT} compact className="shrink-0 flex-nowrap" />

      {/* Spacer keeps the right cluster pinned while search stays left */}
      <div className="flex-1 min-w-0" />

      <div className="flex items-center gap-1 shrink-0">
        <NotificationBell placement="below" className="w-12 h-12 rounded-full" />
        <button
          type="button"
          onClick={showShortcuts}
          className="grid place-items-center w-12 h-12 rounded-full text-muted-foreground hover:bg-muted hover:text-foreground transition-colors"
          title={t("keyboard_shortcuts")}
          aria-label={t("keyboard_shortcuts")}
        >
          <Keyboard className="w-5 h-5" />
        </button>
        {/* Admin (Stalwart admins), as in the navigation rail this bar replaces.
            A hard navigation because /admin lives outside the [locale] tree. */}
        {isStalwartAdmin && (
          <a
            href={`${getPathPrefix()}/admin`}
            onClick={(e) => { interceptLeave(e); }}
            className="relative grid place-items-center w-12 h-12 rounded-full text-muted-foreground hover:bg-muted hover:text-foreground transition-colors"
            title={t("admin")}
            aria-label={hasUpdate ? `${t("admin")}, ${tShell(updateImportant ? "update_important" : "update_available")}` : t("admin")}
          >
            <Shield className="w-5 h-5" />
            {hasUpdate && (
              <span
                className={cn(
                  "absolute top-3 end-3 w-2 h-2 rounded-full ring-2 ring-background",
                  updateImportant ? "bg-destructive" : "bg-warning",
                )}
                aria-hidden="true"
              />
            )}
          </a>
        )}
        <Link
          href="/settings"
          onClick={(e) => { interceptLeave(e); }}
          className="grid place-items-center w-12 h-12 rounded-full text-muted-foreground hover:bg-muted hover:text-foreground transition-colors"
          title={t("settings")}
          aria-label={t("settings")}
        >
          <Settings className="w-5 h-5" />
        </Link>

      </div>
    </header>
  );
}
