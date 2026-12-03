// SPDX-License-Identifier: AGPL-3.0-only
"use client";

import * as React from "react";
import { useTranslations } from "next-intl";
import { Check, ChevronsUpDown, X } from "@/components/icons";
import { Button } from "@/components/ui/button";
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from "@/components/ui/command";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { cn } from "@/lib/cn";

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

const NULL_VALUE = "\u0000none";

/**
 * A choice from a list that can be searched: a field-looking button (role combobox) that opens
 * a Popover with a Command list. Focus goes to the search on open and back to the button on
 * close; Escape closes. For a short list without search use ./select.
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
  const [open, setOpen] = React.useState(false);
  const firstOpen = React.useRef(false);
  const selected = options.find((o) => o.value === value);

  const onOpenChange = (next: boolean) => {
    if (next && !firstOpen.current) {
      firstOpen.current = true;
      onFirstOpen?.();
    }
    setOpen(next);
  };
  const choose = (next: string) => {
    onValueChange(next);
    setOpen(false);
  };

  return (
    <Popover open={open} onOpenChange={onOpenChange}>
      <PopoverTrigger asChild>
        <Button
          {...aria}
          type="button"
          variant="field"
          role="combobox"
          aria-expanded={open}
          aria-haspopup="listbox"
          disabled={disabled}
          className={cn("h-10 w-full px-3", !selected && "text-(--xs-c-muted)", className)}
        >
          <span className="flex min-w-0 items-center gap-2 truncate">
            {selected?.marker}
            <span className="truncate">{selected?.label ?? placeholder ?? t("select_placeholder")}</span>
          </span>
          <ChevronsUpDown className="size-4 shrink-0 text-(--xs-c-muted)" aria-hidden="true" />
        </Button>
      </PopoverTrigger>
      <PopoverContent align="start" className={cn("w-[var(--radix-popover-trigger-width)] min-w-56 p-0", contentClassName)}>
        <Command label={searchPlaceholder ?? t("search_placeholder")}>
          <CommandInput placeholder={searchPlaceholder ?? t("search_placeholder")} />
          <CommandList>
            <CommandEmpty>{emptyText ?? t("no_matches")}</CommandEmpty>
            <CommandGroup>
              {nullable && (
                <CommandItem value={NULL_VALUE} keywords={[nullLabel ?? t("none")]} onSelect={() => choose("")}>
                  <X className="text-(--xs-c-muted)" aria-hidden="true" />
                  <span className="text-(--xs-c-muted)">{nullLabel ?? t("none")}</span>
                </CommandItem>
              )}
              {options.map((option) => (
                <CommandItem
                  key={option.value}
                  value={option.value}
                  keywords={[option.label, ...(option.keywords ?? [])]}
                  onSelect={() => choose(option.value)}
                >
                  <Check className={cn(option.value === value ? "opacity-100" : "opacity-0")} aria-hidden="true" />
                  <span className="flex min-w-0 flex-1 items-center gap-2">
                    {option.marker}
                    <span className="flex min-w-0 flex-col">
                      <span className="truncate">{option.label}</span>
                      {option.description && <span className="truncate text-xs text-(--xs-c-muted)">{option.description}</span>}
                    </span>
                  </span>
                </CommandItem>
              ))}
            </CommandGroup>
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  );
}
