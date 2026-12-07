"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useTranslations, useLocale } from "next-intl";
import { Search, RefreshCw, Lock, AlertCircle, BookUser, CheckSquare, Square, ChevronLeft, ChevronRight, Menu, Users, MapPin, Box, Printer, type AppIcon } from "@/components/icons";
import { ToolbarButton, ToolbarSearch } from "@/components/ui/toolbar";
import { Avatar } from "@/components/ui/avatar";
import { AvatarCheck } from "@/components/ui/avatar-check";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { IconButton } from "@/components/ui/icon-button";
import { ListRow } from "@/components/ui/list-row";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { Spinner } from "@/components/ui/spinner";
import { Text } from "@/components/ui/text";
import { cn } from "@/lib/utils";
import type { IJMAPClient } from "@/lib/jmap/client-interface";
import { useContactStore, type DirectoryEntry } from "@/stores/contact-store";
import { DirectoryListPrint } from "./contact-print-views";

export const DIRECTORY_PAGE_SIZE = 50;

/** Case-insensitive key of a directory entry, used for selection. */
export function directoryKey(entry: DirectoryEntry): string {
  return entry.email.toLowerCase();
}

export function filterDirectory(entries: DirectoryEntry[], query: string, locale?: string): DirectoryEntry[] {
  const q = query.trim().toLowerCase();
  const matched = q
    ? entries.filter((e) =>
      e.name.toLowerCase().includes(q) ||
      e.email.toLowerCase().includes(q) ||
      (e.description?.toLowerCase().includes(q) ?? false))
    : entries;
  const collator = new Intl.Collator(locale, { sensitivity: "base" });
  return [...matched].sort((a, b) => collator.compare(a.name, b.name) || collator.compare(a.email, b.email));
}

/** People, groups or both (#1600). Resources and locations only show under All. */
export type DirectoryTypeFilter = "all" | "people" | "groups";

export function filterDirectoryByType(entries: DirectoryEntry[], filter: DirectoryTypeFilter): DirectoryEntry[] {
  if (filter === "people") return entries.filter((e) => !e.type || e.type === "individual");
  if (filter === "groups") return entries.filter((e) => e.type === "group");
  return entries;
}

function TypeIcon({ type }: { type: DirectoryEntry["type"] }) {
  if (type === "group") return <Users className="xs-ic" data-size="xs" data-tone="muted" />;
  if (type === "location") return <MapPin className="xs-ic" data-size="xs" data-tone="muted" />;
  if (type === "resource") return <Box className="xs-ic" data-size="xs" data-tone="muted" />;
  return null;
}

interface DirectoryBrowserProps {
  client: IJMAPClient | null;
  /** Keys (lowercased addresses) of the checked entries. */
  selected: Set<string>;
  onSelectedChange: (next: Set<string>) => void;
  /** Contacts view: clicking a row opens it. Without this, clicking toggles it. */
  onOpen?: (entry: DirectoryEntry) => void;
  activeKey?: string | null;
  onMenuClick?: () => void;
  autoFocusSearch?: boolean;
  /** Print the entries the search leaves (all pages). */
  onPrint?: () => void;
  /** Set while the list is being printed. */
  printing?: boolean;
  className?: string;
  /**
   * Browse these instead of the server's directory (the recipient picker's
   * Contacts tab): nothing is fetched and there is nothing to refresh.
   */
  entries?: DirectoryEntry[];
  /** With `entries`: the list's name and what an empty list or search says. */
  labels?: { list: string; emptyTitle: string; emptyHint?: string; noMatch: string };
}

/**
 * The company directory (RFC 9670 principals the server lists for this
 * account), read-only: search, pages, multi-select. Used by the Contacts
 * "Directory" entry and the composer's recipient picker.
 */
export function DirectoryBrowser({
  client,
  selected,
  onSelectedChange,
  onOpen,
  activeKey,
  onMenuClick,
  autoFocusSearch,
  onPrint,
  printing = false,
  className,
  entries: ownEntries,
  labels,
}: DirectoryBrowserProps) {
  const t = useTranslations("contacts.directory");
  const tContacts = useTranslations("contacts");
  const tCommon = useTranslations("common");
  const locale = useLocale();
  const directoryEntries = useContactStore((s) => s.directoryPrincipals);
  const directoryStatus = useContactStore((s) => s.directoryStatus);
  const entries = ownEntries ?? directoryEntries;
  const status = ownEntries ? "ready" : directoryStatus;
  const fetchDirectory = useContactStore((s) => s.fetchDirectory);
  const [query, setQuery] = useState("");
  const [page, setPage] = useState(0);
  const [typeFilter, setTypeFilter] = useState<DirectoryTypeFilter>("all");
  const searchRef = useRef<HTMLInputElement>(null);

  // The directory loads at sign-in; fetch here only if that never ran.
  useEffect(() => {
    if (!ownEntries && client && status === "idle") void fetchDirectory(client);
  }, [ownEntries, client, status, fetchDirectory]);

  useEffect(() => {
    if (autoFocusSearch) searchRef.current?.focus();
  }, [autoFocusSearch]);

  // The type switch only appears when the directory holds both kinds.
  const offersTypes = useMemo(
    () => entries.some((e) => e.type === "group") && entries.some((e) => !e.type || e.type === "individual"),
    [entries],
  );
  const activeType = offersTypes ? typeFilter : "all";
  const filtered = useMemo(
    () => filterDirectory(filterDirectoryByType(entries, activeType), query, locale),
    [entries, activeType, query, locale],
  );
  const pageCount = Math.max(1, Math.ceil(filtered.length / DIRECTORY_PAGE_SIZE));
  const currentPage = Math.min(page, pageCount - 1);
  const pageEntries = filtered.slice(currentPage * DIRECTORY_PAGE_SIZE, (currentPage + 1) * DIRECTORY_PAGE_SIZE);

  const loading = status === "loading" || (status === "idle" && !!client);
  const refresh = () => { if (client) void fetchDirectory(client); };

  const toggle = (entry: DirectoryEntry) => {
    const next = new Set(selected);
    const key = directoryKey(entry);
    if (next.has(key)) next.delete(key);
    else next.add(key);
    onSelectedChange(next);
  };

  const pageAllSelected = pageEntries.length > 0 && pageEntries.every((e) => selected.has(directoryKey(e)));
  const togglePage = () => {
    const next = new Set(selected);
    for (const e of pageEntries) {
      if (pageAllSelected) next.delete(directoryKey(e));
      else next.add(directoryKey(e));
    }
    onSelectedChange(next);
  };

  let placeholder: React.ReactNode = null;
  if (entries.length === 0 && ownEntries) {
    placeholder = <StatePanel icon={BookUser} title={labels?.emptyTitle ?? t("empty_title")} hint={labels?.emptyHint} />;
  } else if (entries.length === 0) {
    if (loading) {
      placeholder = (
        <div className="flex flex-col items-center justify-center gap-2 px-6 py-12">
          <Spinner tone="muted" />
          <Text size="sm" tone="muted">{t("loading")}</Text>
        </div>
      );
    } else if (status === "unavailable" || !client) {
      placeholder = <StatePanel icon={BookUser} title={t("unavailable_title")} hint={t("unavailable_hint")} />;
    } else if (status === "forbidden") {
      placeholder = <StatePanel icon={Lock} title={t("forbidden_title")} hint={t("forbidden_hint")} onRetry={refresh} retryLabel={t("retry")} />;
    } else if (status === "error") {
      placeholder = <StatePanel icon={AlertCircle} title={t("error_title")} hint={t("error_hint")} onRetry={refresh} retryLabel={t("retry")} />;
    } else {
      placeholder = <StatePanel icon={BookUser} title={t("empty_title")} hint={t("empty_hint")} />;
    }
  } else if (filtered.length === 0) {
    placeholder = <StatePanel icon={Search} title={labels?.noMatch ?? t("no_match")} />;
  }

  return (
    <div className={cn("flex flex-col h-full min-h-0", className)}>
      <div className="xs-pane border-b">
        <div className="px-3 h-14 flex items-center gap-1">
          {onMenuClick && (
            <ToolbarButton label={tContacts("open_categories")} onClick={onMenuClick}>
              <Menu />
            </ToolbarButton>
          )}
          <ToolbarButton
            label={pageAllSelected ? t("deselect_page") : t("select_page")}
            onClick={togglePage}
            disabled={pageEntries.length === 0}
            active={selected.size > 0}
          >
            {pageAllSelected ? <CheckSquare /> : <Square />}
          </ToolbarButton>
          <ToolbarSearch
            ref={searchRef}
            className="flex-1"
            placeholder={t("search_placeholder")}
            aria-label={t("search_placeholder")}
            autoComplete="off"
            value={query}
            onChange={(e) => { setQuery(e.target.value); setPage(0); }}
            onClear={() => { setQuery(""); setPage(0); }}
            clearLabel={tContacts("clear_search")}
          />
          {!ownEntries && (
            <ToolbarButton
              label={t("refresh")}
              onClick={refresh}
              disabled={!client || status === "loading" || status === "unavailable"}
            >
              {status === "loading" ? <Spinner size="sm" tone="current" /> : <RefreshCw />}
            </ToolbarButton>
          )}
          {onPrint && (
            <ToolbarButton label={tCommon("print")} onClick={onPrint}>
              <Printer />
            </ToolbarButton>
          )}
        </div>
        {offersTypes && (
          <SegmentedControl
            size="sm"
            aria-label={t("filter_label")}
            className="mx-3 mb-2"
            value={activeType}
            onValueChange={(value) => { setTypeFilter(value); setPage(0); }}
            options={[
              { value: "all", label: t("filter_all") },
              { value: "people", label: t("filter_people") },
              { value: "groups", label: t("filter_groups"), icon: <Users className="xs-ic" aria-hidden="true" /> },
            ]}
          />
        )}
        {entries.length > 0 && status === "error" && (
          <Text as="p" role="alert" size="xs" tone="bad" className="px-3 pb-2 -mt-1">{t("refresh_failed")}</Text>
        )}
        {/* A refused listing (Stalwart 1.0 with directory queries off) still
            holds the principals the user knows; nothing failed to refresh. */}
        {entries.length > 0 && status === "forbidden" && (
          <Text as="p" role="status" size="xs" tone="muted" className="px-3 pb-2 -mt-1">{t("forbidden_hint")}</Text>
        )}
      </div>

      <div className="flex-1 min-h-0 overflow-y-auto" role="list" aria-label={labels?.list ?? t("title")}>
        {placeholder ?? pageEntries.map((entry) => {
          const key = directoryKey(entry);
          const checked = selected.has(key);
          const showEmail = entry.name !== entry.email;
          return (
            <ListRow
              key={key}
              rowRole="listitem"
              layout="free"
              onSelect={() => (onOpen ? onOpen(entry) : toggle(entry))}
              data-selected={activeKey === key ? "" : undefined}
              checked={checked && activeKey !== key}
              className="select-none"
            >
              <div className="flex items-center gap-3">
                <AvatarCheck
                  checked={checked}
                  label={t("select_entry", { name: entry.name })}
                  onClick={(e) => { e.stopPropagation(); toggle(entry); }}
                  className="flex-shrink-0"
                >
                  <Avatar name={entry.name} email={entry.email} size="sm" />
                </AvatarCheck>
                <div className="flex-1 min-w-0">
                  <Text size="md" weight="medium" className="flex items-center gap-1.5">
                    <span className="truncate">{entry.name}</span>
                    {entry.type && entry.type !== "individual" && (
                      <span className="flex-shrink-0" title={t(`type.${entry.type}`)}>
                        <TypeIcon type={entry.type} />
                      </span>
                    )}
                  </Text>
                  {showEmail && <Text as="div" size="xs" tone="muted" truncate>{entry.email}</Text>}
                </div>
              </div>
            </ListRow>
          );
        })}
      </div>

      {filtered.length > 0 && (
        <div className="xs-pane flex items-center justify-between gap-2 px-3 py-2 border-t">
          <Text size="xs" tone="muted" numeric>
            {t("range", {
              from: currentPage * DIRECTORY_PAGE_SIZE + 1,
              to: currentPage * DIRECTORY_PAGE_SIZE + pageEntries.length,
              total: filtered.length,
            })}
          </Text>
          {pageCount > 1 && (
            <div className="flex items-center gap-1">
              <IconButton label={t("previous_page")} tone="muted" onClick={() => setPage(currentPage - 1)} disabled={currentPage === 0}>
                <ChevronLeft />
              </IconButton>
              <Text size="xs" tone="muted" numeric>{t("page", { page: currentPage + 1, count: pageCount })}</Text>
              <IconButton label={t("next_page")} tone="muted" onClick={() => setPage(currentPage + 1)} disabled={currentPage >= pageCount - 1}>
                <ChevronRight />
              </IconButton>
            </div>
          )}
        </div>
      )}
            {printing && <DirectoryListPrint entries={filtered} searchQuery={query} />}
    </div>
  );
}

function StatePanel({ icon, title, hint, onRetry, retryLabel }: {
  icon: AppIcon;
  title: string;
  hint?: string;
  onRetry?: () => void;
  retryLabel?: string;
}) {
  return (
    <EmptyState
      compact
      icon={icon}
      title={title}
      description={hint}
      actions={onRetry ? <Button variant="secondary" size="sm" onClick={onRetry}>{retryLabel}</Button> : undefined}
    />
  );
}
