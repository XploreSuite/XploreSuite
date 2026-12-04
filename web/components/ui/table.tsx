// SPDX-License-Identifier: AGPL-3.0-only
"use client";

import * as React from "react";
import { ArrowDown, ArrowUp, ArrowUpDown } from "@/components/icons";
import { cn } from "@/lib/cn";
import { Checkbox } from "./checkbox";
import { Skeleton } from "./skeleton";

export type SortDirection = "ascending" | "descending";
export interface TableSort {
  key: string;
  direction: SortDirection;
}

export interface TableColumn<T> {
  /** Stable key; also the row field read when there is no `cell` / `sortValue`. */
  key: string;
  /** Header text. Put the unit in it: "Amount (₹)". */
  header: React.ReactNode;
  /** The cell's content; default String(row[key]). */
  cell?: (row: T) => React.ReactNode;
  /** Numbers: end-aligned and tabular (and the header too). */
  numeric?: boolean;
  /** The header is a sort button (aria-sort on the header cell). */
  sortable?: boolean;
  /** The value sorted by; default row[key]. */
  sortValue?: (row: T) => string | number | Date | null | undefined;
  /** The text may wrap (descriptions, notes). Cells stay on one line otherwise. */
  wrap?: boolean;
  /** A CSS width for the column, e.g. "12rem" or "1%". */
  width?: string;
  /** This column's cells are row headers (th scope="row"), e.g. the item name. */
  rowHeader?: boolean;
}

export interface TableProps<T> extends Omit<React.HTMLAttributes<HTMLDivElement>, "children"> {
  columns: TableColumn<T>[];
  rows: T[];
  /** A stable key per row (selection uses it). */
  rowKey: (row: T, index: number) => string;
  /** The table's accessible name. Shown above the table unless `captionHidden`. */
  caption?: React.ReactNode;
  captionHidden?: boolean;
  /** Controlled sort; without it the table sorts itself (start with `defaultSort`). */
  sort?: TableSort | null;
  defaultSort?: TableSort | null;
  onSortChange?: (sort: TableSort) => void;
  /** When the table is sorted by the caller (server side), set this so it does not sort `rows` again. */
  manualSort?: boolean;
  /** A checkbox column; rows carry aria-selected. */
  selectable?: boolean;
  /** Controlled selection (row keys); without it the table keeps its own. */
  selected?: string[];
  defaultSelected?: string[];
  onSelectedChange?: (keys: string[]) => void;
  /** The select-all and per-row checkbox names. */
  selectAllLabel?: string;
  selectRowLabel?: (row: T) => string;
  /** Activating a row (click or Enter on the focused row) opens it. */
  onRowClick?: (row: T) => void;
  /** Loading: skeleton rows and aria-busy. */
  loading?: boolean;
  loadingRows?: number;
  /** Shown in one full-width row when there are no rows. */
  empty?: React.ReactNode;
  /** The header stays at the top while the body scrolls (give the frame a maxHeight). */
  stickyHeader?: boolean;
  maxHeight?: number | string;
}

function compare(a: unknown, b: unknown): number {
  if (a == null && b == null) return 0;
  if (a == null) return 1;
  if (b == null) return -1;
  if (a instanceof Date && b instanceof Date) return a.getTime() - b.getTime();
  if (typeof a === "number" && typeof b === "number") return a - b;
  return String(a).localeCompare(String(b), undefined, { numeric: true, sensitivity: "base" });
}

/**
 * Rows of records (the mock's .tw table): bordered frame with the card radius, soft header (Crisp Grid:
 * uppercase 11px; Bold Navy: text-coloured), tabular end-aligned numbers, hairline rows. Sortable
 * headers are buttons inside th[aria-sort]; selectable rows have a checkbox column and aria-selected.
 */
function Table<T>({
  columns,
  rows,
  rowKey,
  caption,
  captionHidden,
  sort: sortProp,
  defaultSort = null,
  onSortChange,
  manualSort,
  selectable,
  selected: selectedProp,
  defaultSelected,
  onSelectedChange,
  selectAllLabel = "Select all rows",
  selectRowLabel,
  onRowClick,
  loading,
  loadingRows = 3,
  empty = "Nothing here yet.",
  stickyHeader,
  maxHeight,
  className,
  style,
  ...props
}: TableProps<T>) {
  const [sortState, setSortState] = React.useState<TableSort | null>(defaultSort);
  const sort = sortProp !== undefined ? sortProp : sortState;
  const [selState, setSelState] = React.useState<string[]>(defaultSelected ?? []);
  const selected = selectedProp ?? selState;
  const selectedSet = React.useMemo(() => new Set(selected), [selected]);
  const captionId = React.useId();

  const shown = React.useMemo(() => {
    if (!sort || manualSort) return rows;
    const col = columns.find((c) => c.key === sort.key);
    if (!col) return rows;
    const value = (r: T) => (col.sortValue ? col.sortValue(r) : (r as Record<string, unknown>)[col.key]);
    const out = [...rows].sort((a, b) => compare(value(a), value(b)));
    return sort.direction === "descending" ? out.reverse() : out;
  }, [rows, columns, sort, manualSort]);

  const keys = shown.map((r, i) => rowKey(r, i));
  const allOn = keys.length > 0 && keys.every((k) => selectedSet.has(k));
  const someOn = !allOn && keys.some((k) => selectedSet.has(k));

  const setSelected = (next: string[]) => {
    if (selectedProp === undefined) setSelState(next);
    onSelectedChange?.(next);
  };
  const toggleSort = (key: string) => {
    const next: TableSort = sort?.key === key && sort.direction === "ascending" ? { key, direction: "descending" } : { key, direction: "ascending" };
    if (sortProp === undefined) setSortState(next);
    onSortChange?.(next);
  };

  const colCount = columns.length + (selectable ? 1 : 0);

  return (
    <div
      data-slot="table"
      className={cn("xs-table-wrap", className)}
      style={{ maxHeight, ...style }}
      // A frame that scrolls must be reachable by keyboard.
      tabIndex={maxHeight !== undefined ? 0 : undefined}
      role={maxHeight !== undefined ? "region" : undefined}
      aria-labelledby={maxHeight !== undefined && caption ? captionId : undefined}
      {...props}
    >
      <table className="xs-table" data-sticky={stickyHeader ? "" : undefined} data-selectable={selectable ? "" : undefined} aria-busy={loading || undefined}>
        {caption ? (
          <caption id={captionId} className={captionHidden ? "xs-sr" : undefined}>
            {caption}
          </caption>
        ) : null}
        <thead>
          <tr>
            {selectable ? (
              <th scope="col" data-select="">
                <Checkbox
                  aria-label={selectAllLabel}
                  checked={allOn ? true : someOn ? "indeterminate" : false}
                  disabled={loading || keys.length === 0}
                  onCheckedChange={() => setSelected(allOn ? selected.filter((k) => !keys.includes(k)) : Array.from(new Set([...selected, ...keys])))}
                />
              </th>
            ) : null}
            {columns.map((c) => {
              const ariaSort = c.sortable ? (sort?.key === c.key ? sort.direction : "none") : undefined;
              const Icon = ariaSort === "ascending" ? ArrowUp : ariaSort === "descending" ? ArrowDown : ArrowUpDown;
              return (
                <th key={c.key} scope="col" aria-sort={ariaSort} data-numeric={c.numeric ? "" : undefined} data-wrap={c.wrap ? "" : undefined} style={c.width ? { width: c.width } : undefined}>
                  {c.sortable ? (
                    <button type="button" className="xs-th-sort" onClick={() => toggleSort(c.key)}>
                      {c.header}
                      <Icon className="xs-ic" aria-hidden />
                    </button>
                  ) : (
                    c.header
                  )}
                </th>
              );
            })}
          </tr>
        </thead>
        <tbody>
          {loading ? (
            Array.from({ length: loadingRows }, (_, i) => (
              <tr key={`loading-${i}`} aria-hidden="true">
                {selectable ? <td data-select="" data-state="loading" /> : null}
                {columns.map((c, j) => (
                  <td key={c.key} data-state="loading" data-numeric={c.numeric ? "" : undefined}>
                    <Skeleton shape="line" style={{ width: c.numeric ? "4rem" : j === 0 ? "70%" : "50%", marginInlineStart: c.numeric ? "auto" : undefined }} />
                  </td>
                ))}
              </tr>
            ))
          ) : shown.length === 0 ? (
            <tr>
              <td colSpan={colCount} data-state="empty">
                {empty}
              </td>
            </tr>
          ) : (
            shown.map((row, i) => {
              const key = keys[i];
              const isOn = selectedSet.has(key);
              return (
                <tr
                  key={key}
                  aria-selected={selectable ? isOn : undefined}
                  data-interactive={onRowClick ? "" : undefined}
                  className={onRowClick ? "focus-inset" : undefined}
                  tabIndex={onRowClick ? 0 : undefined}
                  onClick={
                    onRowClick
                      ? (e) => {
                          if ((e.target as HTMLElement).closest("button, a, input, [role='checkbox']")) return;
                          onRowClick(row);
                        }
                      : undefined
                  }
                  onKeyDown={
                    onRowClick
                      ? (e) => {
                          if (e.target === e.currentTarget && e.key === "Enter") {
                            e.preventDefault();
                            onRowClick(row);
                          }
                        }
                      : undefined
                  }
                >
                  {selectable ? (
                    <td data-select="">
                      <Checkbox
                        aria-label={selectRowLabel ? selectRowLabel(row) : `Select row ${i + 1}`}
                        checked={isOn}
                        onCheckedChange={(v) => setSelected(v === true ? [...selected, key] : selected.filter((k) => k !== key))}
                      />
                    </td>
                  ) : null}
                  {columns.map((c) => {
                    const content = c.cell ? c.cell(row) : String((row as Record<string, unknown>)[c.key] ?? "");
                    const numeric = c.numeric ? "" : undefined;
                    const wrap = c.wrap ? "" : undefined;
                    return c.rowHeader ? (
                      <th key={c.key} scope="row" data-numeric={numeric} data-wrap={wrap}>
                        {content}
                      </th>
                    ) : (
                      <td key={c.key} data-numeric={numeric} data-wrap={wrap}>
                        {content}
                      </td>
                    );
                  })}
                </tr>
              );
            })
          )}
        </tbody>
      </table>
    </div>
  );
}

export { Table };
