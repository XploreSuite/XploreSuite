"use client";

import { useTranslations } from "next-intl";
import { Calendar as CalendarIcon, CheckSquare, Layers } from "@/components/icons";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { Text } from "@/components/ui/text";
import { TermInfo } from "@/components/ui/term";
import type { CalendarComponentType } from "@/lib/jmap/types";

/**
 * What a new calendar is meant to hold. Maps onto the CalDAV
 * supported-calendar-component-set, which sync clients use to decide whether
 * to offer the calendar to calendar apps, todo apps, or both (#760).
 */
export type CalendarKind = "events" | "tasks" | "both";

export const CALENDAR_KIND_COMPONENTS: Record<CalendarKind, CalendarComponentType[]> = {
  events: ["VEVENT"],
  tasks: ["VTODO"],
  both: ["VEVENT", "VTODO"],
};

const KINDS: { kind: CalendarKind; icon: typeof CalendarIcon }[] = [
  { kind: "events", icon: CalendarIcon },
  { kind: "tasks", icon: CheckSquare },
  { kind: "both", icon: Layers },
];

export function CalendarKindPicker({
  value,
  onChange,
  disabled,
}: {
  value: CalendarKind;
  onChange: (kind: CalendarKind) => void;
  disabled?: boolean;
}) {
  const t = useTranslations("calendar.management");
  const labels: Record<CalendarKind, string> = {
    events: t("kind_events"),
    tasks: t("kind_tasks"),
    both: t("kind_both"),
  };

  return (
    <div>
      <Text as="div" size="xs" weight="medium" tone="muted" className="mb-1">
        {t("kind")}
      </Text>
      <SegmentedControl<CalendarKind>
        size="sm"
        aria-label={t("kind")}
        value={value}
        onValueChange={onChange}
        disabled={disabled}
        options={KINDS.map(({ kind, icon: Icon }) => ({ value: kind, label: labels[kind], icon: <Icon className="xs-ic" aria-hidden="true" /> }))}
      />
      <Text as="p" size="xs" tone="muted" className="mt-1">{t("kind_hint")} <TermInfo id="caldav" /></Text>
    </div>
  );
}
