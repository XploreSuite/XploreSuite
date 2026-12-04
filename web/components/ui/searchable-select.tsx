// SPDX-License-Identifier: AGPL-3.0-only
"use client";

import { useState, useRef, useEffect, useLayoutEffect, useMemo, useId, type ReactNode } from "react";
import { Check, ChevronDown, Search } from '@/components/icons';
import { cn } from '@/lib/cn';

export interface SearchableOption {
  value: string;
  label: string;
  /** Shown after the label in smaller text. */
  hint?: string;
  /** Extra text a search should match (names in other languages, offsets). */
  keywords?: string;
  /** Options with the same group are listed under its heading while nothing is typed. */
  group?: string;
  icon?: ReactNode;
  /** Drawn in the muted colour (a "none" choice). */
  muted?: boolean;
}

// Case- and accent-insensitive, so "espanol" finds "Español".
export function foldForSearch(text: string): string {
  return text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
}

export interface SearchableSelectProps {
  value: string;
  options: SearchableOption[];
  onSelect: (value: string) => void;
  /** Accessible name of the button, when its text doesn't say what it picks. */
  ariaLabel?: string;
  searchLabel: string;
  noMatchLabel: string;
  /** What the button shows; the selected option's icon and label by default. */
  renderValue?: (option: SearchableOption | undefined) => ReactNode;
  /** Shown (muted) when no option has the value. Without it the raw value shows. */
  placeholder?: string;
  className?: string;
  /** Replaces the button's look (its layout classes stay), for a picker that sits among icon buttons. */
  buttonClassName?: string;
  menuClassName?: string;
  /**
   * Orders the results, lower first, and can add or drop options:
   * `wordsMatch` says whether every typed word is in the option's text.
   * null leaves the option out. Without it, the matching options keep
   * their order.
   */
  rank?: (query: string, option: SearchableOption, wordsMatch: boolean) => number | null;
  /** Opens the list on mount, for a field that appears because the user asked to change it. */
  defaultOpen?: boolean;
  disabled?: boolean;
  /** Called when the list opens or closes (load options lazily on the first open). */
  onOpenChange?: (open: boolean) => void;
  /** "combobox" for a field-like picker (Combobox); a plain button with a listbox popup by default. */
  triggerRole?: "combobox";
  size?: "sm" | "md" | "lg";
  /** The button's id, so a Field label points at it. */
  id?: string;
  "aria-label"?: string;
  "aria-labelledby"?: string;
  "aria-describedby"?: string;
  "aria-invalid"?: boolean | "true" | "false";
  "aria-required"?: boolean | "true" | "false";
}

/**
 * A button that opens a list with a search box on top: type to filter,
 * arrows and Page Up/Down to move, Enter to pick, Escape to close. Used by
 * the language picker, the time zone picker and Combobox (the one searchable
 * list in the library). Drawn by styles/inputs.css: the button is a field
 * (.xs-input .xs-select-trigger), the list the menu surface (.xs-listbox) with
 * menu rows (.xs-option). The list opens in place, not in a portal: in the
 * desktop app a dialog is a window of its own.
 */
export function SearchableSelect({
  value,
  options,
  onSelect,
  ariaLabel,
  searchLabel,
  noMatchLabel,
  renderValue,
  placeholder,
  className,
  buttonClassName,
  menuClassName,
  rank,
  defaultOpen = false,
  disabled = false,
  onOpenChange,
  triggerRole,
  size,
  id,
  "aria-label": ariaLabelProp,
  ...aria
}: SearchableSelectProps) {
  const [open, setOpenState] = useState(defaultOpen && !disabled);
  const [query, setQuery] = useState('');
  const [active, setActive] = useState(() => (defaultOpen ? Math.max(0, options.findIndex((o) => o.value === value)) : 0));
  const [side, setSide] = useState<'bottom' | 'top'>('bottom');
  const containerRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLUListElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const listId = useId();
  const name = ariaLabelProp ?? ariaLabel;

  const onOpenChangeRef = useRef(onOpenChange);
  useLayoutEffect(() => {
    onOpenChangeRef.current = onOpenChange;
  });
  const setOpen = (next: boolean) => {
    setOpenState(next);
    onOpenChangeRef.current?.(next);
  };

  // A list opened on mount still tells the caller once.
  const announcedDefault = useRef(false);
  useEffect(() => {
    if (open && defaultOpen && !announcedDefault.current) {
      announcedDefault.current = true;
      onOpenChange?.(true);
    }
    // Only the first render's state matters here.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const current = options.find((o) => o.value === value);

  const entries = useMemo(
    () => options.map((o) => ({ ...o, haystack: foldForSearch([o.label, o.value, o.hint, o.keywords].filter(Boolean).join(' ')) })),
    [options],
  );

  const results = useMemo(() => {
    const needle = foldForSearch(query.trim());
    if (!needle) return entries;
    // Every word typed has to match, each anywhere.
    const words = needle.split(/\s+/);
    // An option listed in two groups shows once in the results.
    const seen = new Set<string>();
    if (rank) {
      const ranked: { entry: (typeof entries)[number]; rank: number }[] = [];
      for (const e of entries) {
        if (seen.has(e.value)) continue;
        const r = rank(query, e, words.every((w) => e.haystack.includes(w)));
        if (r === null) continue;
        seen.add(e.value);
        ranked.push({ entry: e, rank: r });
      }
      // Array sort is stable: equal ranks keep the list's order.
      return ranked.sort((a, b) => a.rank - b.rank).map((r) => r.entry);
    }
    return entries.filter((e) => {
      if (seen.has(e.value) || !words.every((w) => e.haystack.includes(w))) return false;
      seen.add(e.value);
      return true;
    });
  }, [entries, query, rank]);

  const close = (refocus: boolean) => {
    setOpen(false);
    if (refocus) buttonRef.current?.focus();
  };

  const pick = (next: string) => {
    onSelect(next);
    close(true);
  };

  // Start on the current value each time the menu opens.
  const toggle = () => {
    if (disabled) return;
    if (open) return close(false);
    setQuery('');
    setActive(Math.max(0, options.findIndex((o) => o.value === value)));
    setOpen(true);
  };

  useEffect(() => {
    if (open) inputRef.current?.focus();
  }, [open]);

  // Open upwards when the list would run off the bottom of the window and there is more room above.
  useLayoutEffect(() => {
    if (!open) return;
    const button = buttonRef.current;
    const panel = panelRef.current;
    const win = button?.ownerDocument.defaultView;
    if (!button || !panel || !win) return;
    const rect = button.getBoundingClientRect();
    const below = win.innerHeight - rect.bottom;
    const needed = panel.offsetHeight + 8;
    setSide(below < needed && rect.top > below ? 'top' : 'bottom');
  }, [open]);

  // Options that arrive after the menu opened (the time zones are read after
  // mount) keep the current value marked, not the first row (pim-p3-14).
  const optionsRef = useRef(options);
  useEffect(() => {
    if (optionsRef.current === options) return;
    optionsRef.current = options;
    if (!open || query) return;
    const index = options.findIndex((o) => o.value === value);
    if (index >= 0) setActive(index);
  }, [options, open, query, value]);

  useEffect(() => {
    if (!open) return;
    listRef.current?.querySelector<HTMLElement>(`[data-index="${active}"]`)?.scrollIntoView({ block: 'nearest' });
  }, [open, active, results]);

  useEffect(() => {
    if (!open) return;
    function handleClick(e: MouseEvent) {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) setOpen(false);
    }
    // Its own document: in the desktop app a dialog has a window of its own.
    const doc = containerRef.current?.ownerDocument ?? document;
    doc.addEventListener("mousedown", handleClick);
    return () => doc.removeEventListener("mousedown", handleClick);
    // setOpen only wraps state and the caller's callback.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  // A picker that becomes disabled while open closes.
  useEffect(() => {
    if (disabled && open) setOpen(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [disabled]);

  const onInputKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    switch (e.key) {
      case 'ArrowDown':
        e.preventDefault();
        setActive((i) => Math.min(results.length - 1, i + 1));
        break;
      case 'ArrowUp':
        e.preventDefault();
        setActive((i) => Math.max(0, i - 1));
        break;
      case 'PageDown':
        e.preventDefault();
        setActive((i) => Math.min(results.length - 1, i + 8));
        break;
      case 'PageUp':
        e.preventDefault();
        setActive((i) => Math.max(0, i - 8));
        break;
      case 'Enter':
        e.preventDefault();
        if (results[active]) pick(results[active].value);
        break;
      case 'Escape':
        e.preventDefault();
        e.stopPropagation();
        close(true);
        break;
      case 'Tab':
        close(false);
        break;
    }
  };

  const onButtonKeyDown = (e: React.KeyboardEvent<HTMLButtonElement>) => {
    // A field-like picker opens from the arrow keys too, as a select does.
    if (!open && !disabled && (e.key === 'ArrowDown' || e.key === 'ArrowUp') && !e.altKey) {
      e.preventDefault();
      toggle();
    }
  };

  const showGroups = !query.trim();
  const custom = buttonClassName !== undefined;

  return (
    <div ref={containerRef} className={cn("xs-combo", className)} data-slot="searchable-select">
      <button
        type="button"
        ref={buttonRef}
        id={id}
        onClick={toggle}
        onKeyDown={onButtonKeyDown}
        disabled={disabled}
        data-size={size}
        data-placeholder={!current && placeholder ? '' : undefined}
        // buttonClassName replaces the field look; the layout (.xs-select-trigger) stays.
        className={cn(custom ? "flex w-full items-center gap-2" : "xs-input", "xs-select-trigger", buttonClassName)}
        role={triggerRole}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? listId : undefined}
        aria-label={name}
        {...aria}
      >
        {renderValue ? renderValue(current) : (
          <span className="xs-select-value">
            {current?.icon}
            <span>{current?.label ?? placeholder ?? value}</span>
          </span>
        )}
        <ChevronDown className="xs-ic" data-chevron="" aria-hidden="true" />
      </button>

      {open && (
        <div
          ref={panelRef}
          className={cn("xs-listbox end-0 w-64 max-w-[80vw]", menuClassName)}
          data-search=""
          data-side={side}
          data-animate=""
        >
          <div className="xs-listbox-search">
            <Search className="xs-ic" aria-hidden="true" />
            <input
              ref={inputRef}
              type="text"
              role="combobox"
              aria-expanded="true"
              aria-controls={listId}
              aria-autocomplete="list"
              aria-activedescendant={results[active] ? `${listId}-${active}` : undefined}
              aria-label={searchLabel}
              placeholder={searchLabel}
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                setActive(0);
              }}
              onKeyDown={onInputKeyDown}
              autoComplete="off"
              spellCheck={false}
            />
          </div>
          <ul ref={listRef} id={listId} role="listbox" aria-label={name} className="xs-listbox-viewport max-h-72">
            {results.map((option, index) => {
              const heading = showGroups && option.group && option.group !== results[index - 1]?.group ? option.group : null;
              return [
                heading && (
                  <li key={`group-${heading}`} role="presentation" className="xs-listbox-label">
                    {heading}
                  </li>
                ),
                <li
                  key={`${option.group ?? ''}:${option.value}`}
                  id={`${listId}-${index}`}
                  data-index={index}
                  role="option"
                  aria-selected={option.value === value}
                  data-active={index === active ? '' : undefined}
                  data-muted={option.muted ? '' : undefined}
                  onMouseMove={() => setActive(index)}
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => pick(option.value)}
                  className="xs-option"
                >
                  {option.icon}
                  <span className="xs-option-text"><span dir="auto">{option.label}</span></span>
                  {option.hint && <span className="xs-option-hint">{option.hint}</span>}
                  <span className="xs-option-check">{option.value === value && <Check className="xs-ic" aria-hidden="true" />}</span>
                </li>,
              ];
            })}
            {results.length === 0 && (
              <li className="xs-listbox-empty" role="presentation">{noMatchLabel}</li>
            )}
          </ul>
        </div>
      )}
    </div>
  );
}
