"use client";

import { useTranslations } from "next-intl";
import { cn } from "@/lib/utils";
import { ChevronDown, ChevronUp, FoldVertical, UnfoldVertical } from "@/components/icons";
import { formatDisplayHour, type DisplayHours } from "@/lib/calendar-display-range";
import { GridButton } from "@/components/ui/calendar-grid";

interface HiddenEventsIndicatorProps {
  count: number;
  direction: "before" | "after";
  onReveal: () => void;
  /** False for a day scrolled out of view: Tab skips it. */
  tabbable?: boolean;
}

/**
 * Marks a day column that has events above or below the visible hours
 * (#1164); clicking it shows the whole day at the first of them.
 */
export function HiddenEventsIndicator({ count, direction, onReveal, tabbable = true }: HiddenEventsIndicatorProps) {
  const t = useTranslations("calendar.events");
  const label = direction === "before" ? t("hidden_before", { count }) : t("hidden_after", { count });
  const Icon = direction === "before" ? ChevronUp : ChevronDown;
  // A plain wrapper places and centres the pill: the library button resets its own margin, so
  // mx-auto on the button itself loses. The wrapper lets clicks through to the column.
  return (
    <div
      data-hidden-events-wrap={direction}
      className={cn(
        "pointer-events-none absolute inset-x-0 z-20 flex justify-center",
        direction === "before" ? "top-0.5" : "bottom-0.5",
      )}
    >
      <GridButton
        variant="pill"
        data-hidden-events={direction}
        tabIndex={tabbable ? undefined : -1}
        title={label}
        aria-label={label}
        // The column starts drag-to-create on pointer down.
        onPointerDown={(e) => e.stopPropagation()}
        onClick={(e) => { e.stopPropagation(); onReveal(); }}
        className="pointer-events-auto flex items-center gap-0.5 px-1.5 py-0.5"
      >
        <Icon className="h-3 w-3" />
        <span>{count}</span>
      </GridButton>
    </div>
  );
}

interface AllHoursToggleProps {
  showAllHours: boolean;
  configured: DisplayHours;
  timeFormat: "12h" | "24h";
  onToggle: () => void;
  className?: string;
}

/** Switches a time grid between the configured hours and the whole day. */
export function AllHoursToggle({ showAllHours, configured, timeFormat, onToggle, className }: AllHoursToggleProps) {
  const t = useTranslations("calendar.events");
  const label = showAllHours
    ? t("show_display_hours", {
        start: formatDisplayHour(configured.startMinutes / 60, timeFormat),
        end: formatDisplayHour(configured.endMinutes / 60, timeFormat),
      })
    : t("show_all_hours");
  const Icon = showAllHours ? FoldVertical : UnfoldVertical;
  return (
    <GridButton
      variant="quiet"
      data-all-hours-toggle
      aria-pressed={showAllHours}
      aria-label={label}
      title={label}
      onClick={onToggle}
      className={cn("flex items-center justify-center p-1", className)}
    >
      <Icon className="h-3.5 w-3.5" />
    </GridButton>
  );
}
