// SPDX-License-Identifier: AGPL-3.0-only
"use client";

import { useTranslations } from "next-intl";
import { Filter } from "@/components/icons";
import { SearchBox, type ContactSearchField } from "@/components/search/search-box";
import { Badge } from "@/components/ui/badge";
import { ToolbarSearchAction } from "@/components/ui/toolbar";
import type { ContactSuggestion } from "@/lib/search-suggestions";

/**
 * The mail search's wiring: the one set of props Mountain View's top bar
 * (MvTopBar's `search`) and the default layout's field both take, so there is
 * one search, wherever it is drawn.
 */
export interface MailSearchWiring {
  query: string;
  onQueryChange: (query: string) => void;
  onSubmit: (query: string) => void;
  onClear: () => void;
  onSelectContact: (contact: ContactSuggestion, field: ContactSearchField) => void;
  /** Opens the advanced-filter panel. */
  onToggleFilters: () => void;
  filtersOpen: boolean;
  activeFilterCount: number;
  disabled?: boolean;
  /** Receives the node under the field the advanced-filter panel drops from (FilterPanelHost). */
  onFilterAnchorChange?: (node: HTMLDivElement | null) => void;
}

/**
 * The default layout's mail search field: the search box with its contact
 * suggestions, and the advanced-filter toggle (with the count of filters in
 * force) at its end. In the top bar (`place="bar"`) it also marks the spot
 * under itself the filter panel drops from; in the list header the panel stays
 * in the list column.
 */
export function MailSearchField({
  search,
  place,
  autoFocus,
  title,
}: {
  search: MailSearchWiring;
  place: "bar" | "header";
  autoFocus?: boolean;
  /** Why it is disabled (the scheduled view). */
  title?: string;
}) {
  const t = useTranslations();
  const count = search.activeFilterCount;
  const field = (
    <SearchBox
      value={search.query}
      onChange={search.onQueryChange}
      autoFocus={autoFocus}
      onSubmit={search.onSubmit}
      onClear={search.onClear}
      onSelectContact={search.onSelectContact}
      disabled={search.disabled}
      title={title}
      trailing={
        <ToolbarSearchAction
          onClick={search.onToggleFilters}
          disabled={search.disabled}
          active={search.filtersOpen || count > 0}
          title={title ?? t("advanced_search.toggle_filters")}
          aria-label={t("advanced_search.toggle_filters")}
          aria-pressed={search.filtersOpen}
          data-search-filter-toggle=""
        >
          <Filter className="w-4 h-4" />
          {!search.filtersOpen && count > 0 && (
            <span className="absolute -top-2 -end-2">
              <Badge variant="count">{count}</Badge>
            </span>
          )}
        </ToolbarSearchAction>
      }
    />
  );
  if (place === "header") return field;
  return (
    <div className="relative flex flex-1 min-w-0 items-center" data-mail-top-search="">
      {field}
      {/* Where the advanced-filter panel drops from: the field's own box. It
          only marks the spot; the panel is drawn at the end of <body>. */}
      <div
        ref={search.onFilterAnchorChange}
        aria-hidden
        data-mail-filter-anchor=""
        className="pointer-events-none absolute start-0 end-0 top-full h-0"
      />
    </div>
  );
}
