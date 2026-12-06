"use client";

import type { ReactNode } from "react";
import { useTranslations } from "next-intl";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { IconButton } from "@/components/ui/icon-button";
import { NativeSelect } from "@/components/ui/native-select";
import { Text } from "@/components/ui/text";
import { Trash2, Plus } from "@/components/icons";
import type { Calendar, CalendarEvent, CalendarEventAlert } from "@/lib/jmap/types";
import {
  describeAlert,
  getEffectiveAlerts,
  newAlertRow,
  type AlertAction,
  type AlertRow,
  type AlertUnit,
} from "@/lib/calendar-alerts";

type CalendarT = ReturnType<typeof useTranslations>;

/** "15 minutes before", plus "by email" for email alerts. */
export function formatAlertRowLabel(row: Omit<AlertRow, "id">, t: CalendarT): string {
  let label: string;
  switch (row.unit) {
    case "at_time": label = t("alerts.at_time"); break;
    case "minutes": label = t("alerts.minutes_before", { count: row.value }); break;
    case "hours": label = t("alerts.hours_before", { count: row.value }); break;
    case "days": label = t("alerts.days_before", { count: row.value }); break;
    case "weeks": label = t("alerts.weeks_before", { count: row.value }); break;
  }
  return row.action === "email" ? t("alerts.by_email", { label }) : label;
}

/** One line for an event's effective alerts, calendar defaults included. */
export function formatEventAlertsLabel(event: CalendarEvent, calendars: Calendar[], t: CalendarT): string | null {
  const alerts = getEffectiveAlerts(event, calendars);
  if (!alerts) return null;
  const labels: string[] = [];
  for (const alert of Object.values(alerts)) {
    const row = describeAlert(alert);
    if (row) labels.push(formatAlertRowLabel(row, t));
  }
  return labels.length > 0 ? labels.join(", ") : null;
}

/** Read-only list of an alert map, for alerts that come from calendar defaults. */
export function AlertSummary({ alerts }: { alerts: Record<string, CalendarEventAlert> | null }) {
  const t = useTranslations("calendar");
  const labels: string[] = [];
  let other = 0;
  for (const alert of Object.values(alerts ?? {})) {
    const row = describeAlert(alert);
    if (row) labels.push(formatAlertRowLabel(row, t));
    else other += 1;
  }
  if (labels.length === 0 && other === 0) {
    return <Text as="p" size="sm" tone="muted">{t("alerts.none")}</Text>;
  }
  return (
    <ul className="space-y-0.5">
      {labels.map((label, i) => <Text as="li" size="sm" key={i}>{label}</Text>)}
      {other > 0 && <Text as="li" size="sm" tone="muted">{t("alerts.other", { count: other })}</Text>}
    </ul>
  );
}

interface AlertListEditorProps {
  rows: AlertRow[];
  onChange: (rows: AlertRow[]) => void;
  /** Alerts the rows can't show (absolute, after the start); saved unchanged. */
  keptCount?: number;
  disabled?: boolean;
  /** Shown next to "Add reminder". */
  extraAction?: ReactNode;
}

/**
 * Edits reminders as rows of amount, unit and action (notification or email).
 * Each row is an offset before the start; alerts that don't fit stay with the
 * caller and are only counted here.
 */
export function AlertListEditor({ rows, onChange, keptCount = 0, disabled = false, extraAction }: AlertListEditorProps) {
  const t = useTranslations("calendar");

  const update = (id: string, patch: Partial<Omit<AlertRow, "id">>) => {
    onChange(rows.map((r) => (r.id === id ? { ...r, ...patch } : r)));
  };

  return (
    <div>
      {rows.length === 0 && keptCount === 0 ? (
        <Text as="p" size="sm" tone="muted">{t("alerts.none")}</Text>
      ) : (
        <div className="space-y-2">
          {rows.map((row) => (
            <div key={row.id} className="flex items-center gap-2">
              {row.unit !== "at_time" && (
                <Input
                  type="number"
                  min={1}
                  max={999}
                  value={row.value}
                  disabled={disabled}
                  onChange={(e) => {
                    const n = parseInt(e.target.value, 10);
                    update(row.id, { value: Number.isFinite(n) ? Math.max(1, n) : 1 });
                  }}
                  className="w-20"
                  aria-label={t("alerts.amount")}
                />
              )}
              <NativeSelect
                value={row.unit}
                disabled={disabled}
                onChange={(e) => {
                  const unit = e.target.value as AlertUnit;
                  update(row.id, { unit, value: unit === "at_time" ? 0 : (row.value || 1) });
                }}
                wrapperClassName="flex-1 min-w-0"
                aria-label={t("alerts.unit")}
              >
                <option value="at_time">{t("alerts.at_time")}</option>
                <option value="minutes">{t("alerts.unit_minutes_before")}</option>
                <option value="hours">{t("alerts.unit_hours_before")}</option>
                <option value="days">{t("alerts.unit_days_before")}</option>
                <option value="weeks">{t("alerts.unit_weeks_before")}</option>
              </NativeSelect>
              <NativeSelect
                value={row.action}
                disabled={disabled}
                onChange={(e) => update(row.id, { action: e.target.value as AlertAction })}
                aria-label={t("alerts.action")}
              >
                <option value="display">{t("alerts.action_display")}</option>
                <option value="email">{t("alerts.action_email")}</option>
              </NativeSelect>
              <IconButton
                tone="muted"
                disabled={disabled}
                onClick={() => onChange(rows.filter((r) => r.id !== row.id))}
                label={t("alerts.remove")}
              >
                <Trash2 className="w-4 h-4" />
              </IconButton>
            </div>
          ))}
          {keptCount > 0 && (
            <Text as="p" size="xs" tone="muted">{t("alerts.kept", { count: keptCount })}</Text>
          )}
        </div>
      )}
      <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1">
        <Button
          variant="link"
          size="sm"
          disabled={disabled}
          onClick={() => onChange([...rows, newAlertRow(10, "minutes")])}
          leadingIcon={<Plus className="w-4 h-4" />}
        >
          {t("alerts.add")}
        </Button>
        {extraAction}
      </div>
    </div>
  );
}
