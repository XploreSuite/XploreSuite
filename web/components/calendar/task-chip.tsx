"use client";

import { useTranslations } from "next-intl";
import { cn } from "@/lib/utils";
import { GridTaskChip, GridTaskCheck, GridTaskOpen } from "@/components/ui/calendar-grid";
import type { Calendar, CalendarTask } from "@/lib/jmap/types";
import { useCvdColor } from "@/hooks/use-cvd-color";

interface CalendarTaskChipProps {
  task: CalendarTask;
  calendar?: Calendar;
  onToggleComplete?: (task: CalendarTask) => void;
  onSelect?: (task: CalendarTask) => void;
  /** A full row for a finger: 44px tall, a bigger circle with a 44px hit area (phone day view). */
  touch?: boolean;
  /** False for a day scrolled out of view: Tab skips it. */
  tabbable?: boolean;
  className?: string;
}

/**
 * A task on its due day in the month and week grids (#1107). The circle
 * toggles completion; the title opens the task in the editor.
 */
export function CalendarTaskChip({ task, calendar, onToggleComplete, onSelect, touch = false, tabbable = true, className }: CalendarTaskChipProps) {
  const t = useTranslations("calendar");
  const paint = useCvdColor();
  const isCompleted = task.progress === "completed";
  const color = paint(calendar?.color || "#3b82f6");
  const title = task.title || t("tasks.no_title");

  return (
    <GridTaskChip
      data-calendar-task={task.id}
      color={color}
      size={touch ? "touch" : "compact"}
      className={cn(
        "ps-[3px] flex items-center overflow-hidden",
        touch ? "min-h-11" : "h-full",
        className,
      )}
    >
      <GridTaskCheck
        done={isCompleted}
        label={isCompleted ? t("tasks.mark_incomplete") : t("tasks.mark_complete")}
        tabIndex={tabbable ? undefined : -1}
        onClick={(e) => { e.stopPropagation(); onToggleComplete?.(task); }}
        className={cn(
          "flex items-center flex-shrink-0",
          // 24px wide, so the circle keeps a 24px target next to the title.
          touch ? "self-stretch w-11 justify-center" : "h-full w-6 justify-center",
        )}
      />
      <GridTaskOpen
        done={isCompleted}
        tabIndex={tabbable ? undefined : -1}
        onClick={(e) => { e.stopPropagation(); onSelect?.(task); }}
        className={cn(
          "flex-1 min-w-0 truncate text-start",
          touch ? "self-stretch" : "h-full",
          isCompleted && "line-through",
        )}
        title={title}
        dir="auto"
      >
        {title}
      </GridTaskOpen>
    </GridTaskChip>
  );
}
