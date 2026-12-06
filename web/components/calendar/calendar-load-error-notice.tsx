"use client";

import { useTranslations } from "next-intl";
import { Banner } from "@/components/ui/banner";
import { Button } from "@/components/ui/button";

interface CalendarLoadErrorNoticeProps {
  /** What failed to load: the visible range of events, or the task list. */
  what?: "events" | "tasks";
  onRetry: () => void;
}

/**
 * Shown above the grid (or the task list) while it could not be loaded. It
 * keeps what it had, so this says why that may be out of date.
 */
export function CalendarLoadErrorNotice({ what = "events", onRetry }: CalendarLoadErrorNoticeProps) {
  const t = useTranslations("calendar.status");
  return (
    <Banner
      role="alert"
      variant="warning"
      layout="bar"
      actions={
        <Button variant="secondary" size="sm" onClick={onRetry}>
          {t("retry")}
        </Button>
      }
    >
      {what === "tasks" ? t("tasks_load_failed") : t("events_load_failed")}
    </Banner>
  );
}
