"use client";

import { useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { CopyChip } from "@/components/ui/copy-chip";
import { toast } from "@/stores/toast-store";

interface CopyValueChipProps {
  /** What a click copies: a booking reference, order or tracking number. */
  value: string;
  /**
   * The button's tooltip, naming what is copied ("Copy booking reference QX7K2M"). Read out without
   * the value, after the visible text: "QX7K2M, Copy booking reference".
   */
  copyLabel: string;
  /** The toast after copying ("Booking reference copied"). */
  copiedMessage: string;
  /** A visible label in front of the value ("Booking reference"). */
  label?: string;
  /** md: as tall as the buttons of an action row. */
  size?: "sm" | "md";
  /** Layout only. */
  className?: string;
}

/** A number from a booking or parcel card; a click copies it. Looks like the verification code chip. */
export function CopyValueChip({ value, copyLabel, copiedMessage, label, size, className }: CopyValueChipProps) {
  const t = useTranslations("email_viewer.structured_mail");
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!copied) return;
    const timer = setTimeout(() => setCopied(false), 2000);
    return () => clearTimeout(timer);
  }, [copied]);

  // The visible value already starts the name; the action says it once more only in the tooltip.
  const actionLabel = copyLabel.split(value).join("").replace(/\s+/g, " ").trim();

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(true);
      toast.success(copiedMessage);
    } catch {
      toast.error(t("copy_failed"));
    }
  };

  return (
    <CopyChip
      value={value}
      label={label}
      copied={copied}
      size={size}
      onClick={(e) => { e.stopPropagation(); void copy(); }}
      title={copyLabel}
      actionLabel={actionLabel}
      data-testid="copy-value-chip"
      className={className}
    />
  );
}
