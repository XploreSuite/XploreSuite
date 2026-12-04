// SPDX-License-Identifier: AGPL-3.0-only
"use client";
//
// XploreSuite Pagination: "1–50 of 1,248", Previous / page numbers with gaps / Next, and rows per
// page. A <nav> landmark; the current page has aria-current="page"; Previous / Next are disabled at
// the ends; every number button is named "Page 3". compact: "Page 3 of 25" between the arrows (a
// phone, a dialog). Look: styles/navigation.css .xs-pager (the current page in the theme's
// selection: --xs-ui-seg-on-*).
//
//   <Pagination page={page} pageSize={50} total={1248} onPageChange={setPage}
//     pageSizeOptions={[25, 50, 100]} onPageSizeChange={setPageSize} />
//   Strings default to English; pass `labels` from the app's messages.
import * as React from "react";
import { ChevronDown, ChevronLeft, ChevronRight } from "@/components/icons";
import { cn } from "@/lib/cn";

export interface PaginationLabels {
  nav: string;
  previous: string;
  next: string;
  /** "Page {page}" */
  page: (page: number) => string;
  /** "{from}–{to} of {total}" (the numbers are already formatted) */
  range: (from: string, to: string, total: string) => React.ReactNode;
  /** "Page {page} of {count}" (compact) */
  pageOf: (page: string, count: string) => string;
  rowsPerPage: string;
  /** Read when there is nothing to page. */
  empty: string;
}

export const PAGINATION_LABELS_EN: PaginationLabels = {
  nav: "Pagination",
  previous: "Previous page",
  next: "Next page",
  page: (p) => `Page ${p}`,
  range: (from, to, total) => (
    <>
      <b>
        {from}–{to}
      </b>{" "}
      of {total}
    </>
  ),
  pageOf: (p, c) => `Page ${p} of ${c}`,
  rowsPerPage: "Rows per page",
  empty: "No items",
};

export interface PaginationProps extends Omit<React.HTMLAttributes<HTMLElement>, "onChange"> {
  /** The current page, from 1. */
  page: number;
  onPageChange: (page: number) => void;
  /** Items per page. */
  pageSize: number;
  /** All items. Give this or pageCount. */
  total?: number;
  /** Pages, when the total is not known exactly. */
  pageCount?: number;
  pageSizeOptions?: ReadonlyArray<number>;
  onPageSizeChange?: (size: number) => void;
  /** Page numbers either side of the current one (default 1). */
  siblings?: number;
  /** "Page 3 of 25" instead of the numbers. */
  compact?: boolean;
  /** A page is loading: the controls stay, the numbers dim (aria-busy). */
  busy?: boolean;
  disabled?: boolean;
  /** For number formatting (default: the page's language). */
  locale?: string;
  labels?: Partial<PaginationLabels>;
}

export type PageToken = number | "gap-start" | "gap-end";

/** The page buttons to show: first, last, the current one with `siblings` either side, gaps between. */
export function pageTokens(page: number, count: number, siblings = 1): PageToken[] {
  if (count <= 0) return [];
  const slots = siblings * 2 + 5; // first, last, current, siblings, two gaps
  if (count <= slots) return Array.from({ length: count }, (_, i) => i + 1);
  const current = Math.min(Math.max(1, page), count);
  const left = Math.max(current - siblings, 1);
  const right = Math.min(current + siblings, count);
  const showLeftGap = left > 3;
  const showRightGap = right < count - 2;
  if (!showLeftGap && showRightGap) {
    const n = 3 + 2 * siblings;
    return [...Array.from({ length: n }, (_, i) => i + 1), "gap-end", count];
  }
  if (showLeftGap && !showRightGap) {
    const n = 3 + 2 * siblings;
    return [1, "gap-start", ...Array.from({ length: n }, (_, i) => count - n + 1 + i)];
  }
  return [1, "gap-start", ...Array.from({ length: right - left + 1 }, (_, i) => left + i), "gap-end", count];
}

function docLocale(): string | undefined {
  if (typeof document === "undefined") return undefined;
  return document.documentElement.lang || undefined;
}

/** Pages of a long list. See the file header. */
export const Pagination = React.forwardRef<HTMLElement, PaginationProps>(
  (
    { page, onPageChange, pageSize, total, pageCount, pageSizeOptions, onPageSizeChange, siblings = 1, compact, busy, disabled, locale, labels: labelsIn, className, ...rest },
    ref,
  ) => {
    const labels = { ...PAGINATION_LABELS_EN, ...labelsIn };
    const sizeId = React.useId();
    const fmt = React.useMemo(() => {
      try {
        return new Intl.NumberFormat(locale ?? docLocale());
      } catch {
        return new Intl.NumberFormat("en");
      }
    }, [locale]);
    const count = Math.max(0, pageCount ?? (total !== undefined ? Math.ceil(total / Math.max(1, pageSize)) : 0));
    const current = count === 0 ? 0 : Math.min(Math.max(1, page), count);
    const go = (p: number) => {
      if (disabled || p < 1 || p > count || p === current) return;
      onPageChange(p);
    };

    let range: React.ReactNode = null;
    if (total !== undefined) {
      if (total === 0) range = labels.empty;
      else {
        const from = (current - 1) * pageSize + 1;
        const to = Math.min(current * pageSize, total);
        range = labels.range(fmt.format(from), fmt.format(to), fmt.format(total));
      }
    }

    return (
      <nav
        ref={ref}
        aria-label={labels.nav}
        aria-busy={busy || undefined}
        data-slot="pagination"
        data-compact={compact ? "" : undefined}
        className={cn("xs-pager", className)}
        {...rest}
      >
        {range !== null && <span className="xs-pager-range">{range}</span>}
        {pageSizeOptions && onPageSizeChange && pageSizeOptions.length > 1 && (
          <span className="xs-pager-size">
            <label htmlFor={sizeId}>{labels.rowsPerPage}</label>
            <span className="xs-select-native">
              <select
                id={sizeId}
                className="xs-input"
                data-size="sm"
                value={pageSize}
                disabled={disabled}
                onChange={(e) => onPageSizeChange(Number(e.target.value))}
              >
                {pageSizeOptions.map((n) => (
                  <option key={n} value={n}>
                    {fmt.format(n)}
                  </option>
                ))}
              </select>
              <ChevronDown className="xs-ic" aria-hidden="true" />
            </span>
          </span>
        )}
        <div className="xs-pager-nav">
          <button
            type="button"
            className="xs-pager-btn"
            data-dir="prev"
            aria-label={labels.previous}
            title={labels.previous}
            disabled={disabled || current <= 1}
            onClick={() => go(current - 1)}
          >
            <ChevronLeft className="xs-ic" aria-hidden="true" />
          </button>
          {compact ? (
            <span className="xs-pager-status" aria-live="polite">
              {labels.pageOf(fmt.format(current), fmt.format(count))}
            </span>
          ) : (
            <ul className="xs-pager-pages">
              {pageTokens(current, count, siblings).map((t) =>
                typeof t === "number" ? (
                  <li key={t}>
                    <button
                      type="button"
                      className="xs-pager-btn"
                      aria-label={labels.page(t)}
                      aria-current={t === current ? "page" : undefined}
                      disabled={disabled}
                      onClick={() => go(t)}
                    >
                      {fmt.format(t)}
                    </button>
                  </li>
                ) : (
                  <li key={t} className="xs-pager-gap" aria-hidden="true">
                    …
                  </li>
                ),
              )}
            </ul>
          )}
          <button
            type="button"
            className="xs-pager-btn"
            data-dir="next"
            aria-label={labels.next}
            title={labels.next}
            disabled={disabled || current >= count}
            onClick={() => go(current + 1)}
          >
            <ChevronRight className="xs-ic" aria-hidden="true" />
          </button>
        </div>
      </nav>
    );
  },
);
Pagination.displayName = "Pagination";
