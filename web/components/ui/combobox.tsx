// SPDX-License-Identifier: AGPL-3.0-only
"use client";

import * as React from "react";
import { useTranslations } from "next-intl";
import { SearchableSelect, type SearchableOption } from "@/components/ui/searchable-select";

export interface ComboboxOption {
  value: string;
  label: string;
  description?: string;
  /** Drawn before the label (a colour dot, a flag). Decorative. */
  marker?: React.ReactNode;
  /** More words the search matches. */
  keywords?: string[];
}

export interface ComboboxProps {
  options: ComboboxOption[];
  value: string;
  onValueChange: (value: string) => void;
  placeholder?: string;
  searchPlaceholder?: string;
  emptyText?: string;
  disabled?: boolean;
  /** Offer "none" first; choosing it calls onValueChange(""). */
  nullable?: boolean;
  nullLabel?: string;
  /** Called the first time the list opens (load the options lazily). */
  onFirstOpen?: () => void;
  className?: string;
  contentClassName?: string;
  id?: string;
  "aria-invalid"?: boolean;
  "aria-describedby"?: string;
  "aria-labelledby"?: string;
  "aria-label"?: string;
}

// The "none" row's value inside the list; the caller sees "".
const NULL_VALUE = "\u0000none";

/**
 * A choice from a list that can be searched: a field-looking button (role combobox) that opens
 * the list with a search box; focus goes to the search on open and back to the button on close;
 * Escape closes. One implementation: this is SearchableSelect with the Combobox props (options
 * with descriptions and markers, a "none" row, a lazy first open). For a short list without
 * search use ./select.
 */
export function Combobox({
  options,
  value,
  onValueChange,
  placeholder,
  searchPlaceholder,
  emptyText,
  disabled,
  nullable,
  nullLabel,
  onFirstOpen,
  className,
  contentClassName,
  ...aria
}: ComboboxProps) {
  const t = useTranslations("xs_ui");
  const firstOpen = React.useRef(false);
  const none = nullLabel ?? t("none");

  const items = React.useMemo<SearchableOption[]>(() => {
    const mapped = options.map((o) => ({
      value: o.value,
      label: o.label,
      hint: o.description,
      icon: o.marker,
      keywords: o.keywords?.join(" "),
    }));
    return nullable ? [{ value: NULL_VALUE, label: none, muted: true }, ...mapped] : mapped;
  }, [options, nullable, none]);

  return (
    <SearchableSelect
      {...aria}
      triggerRole="combobox"
      className={className}
      menuClassName={["start-0 w-auto min-w-56", contentClassName].filter(Boolean).join(" ")}
      value={value}
      options={items}
      onSelect={(next) => onValueChange(next === NULL_VALUE ? "" : next)}
      placeholder={placeholder ?? t("select_placeholder")}
      searchLabel={searchPlaceholder ?? t("search_placeholder")}
      noMatchLabel={emptyText ?? t("no_matches")}
      disabled={disabled}
      onOpenChange={(open) => {
        if (open && !firstOpen.current) {
          firstOpen.current = true;
          onFirstOpen?.();
        }
      }}
    />
  );
}
