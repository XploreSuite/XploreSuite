"use client";

import { useEffect, type RefObject } from "react";
import { Progress } from "@/components/ui/progress";
import { useSettingsStore } from "@/stores/settings-store";

/**
 * Keeps the focus in the dialog when its buttons change under it: Import or
 * Export turns into the progress view, then into the summary, and the button
 * that had the focus is gone. `stage` names the view; `target` is the button
 * to focus in it.
 */
export function useFocusOnStage(target: RefObject<HTMLElement | null>, stage: string): void {
  useEffect(() => {
    const el = target.current;
    if (!el) return;
    const dialog = el.closest('[role="dialog"], [role="alertdialog"]');
    if (!dialog || !dialog.contains(document.activeElement)) el.focus();
  }, [target, stage]);
}

/** The bar of an import or export, 0 to 1; indeterminate while nothing is known. */
export function TransferBar({ fraction, label, paused }: { fraction: number | null; label: string; paused?: boolean }) {
  const percent = fraction === null ? null : Math.round(Math.max(0, Math.min(1, fraction)) * 100);
  return (
    <Progress
      label={label}
      value={percent ?? undefined}
      indeterminate={percent === null}
      tone={paused ? "warn" : "primary"}
      className="w-full"
    />
  );
}

/** A server limit in the server's own unit: Stalwart's 50000000 bytes are "50 MB" (not the 48 MB of a 1024-based size). */
export function serverMegabytes(bytes: number): string {
  return `${Math.round(bytes / 1_000_000)} MB`;
}

/** "14:00", or a date and time when the moment isn't today; in the app's 12- or 24-hour setting. */
export function formatClock(ms: number, locale: string, now = Date.now()): string {
  const date = new Date(ms);
  const sameDay = new Date(now).toDateString() === date.toDateString();
  const hour12 = useSettingsStore.getState().timeFormat === "12h";
  return new Intl.DateTimeFormat(locale, sameDay ? { hour: "2-digit", minute: "2-digit", hour12 } : { dateStyle: "medium", timeStyle: "short", hour12 }).format(date);
}
