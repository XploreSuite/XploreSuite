"use client";

import { useMemo } from "react";
import { useTranslations } from "next-intl";
import { ListTodo, Circle, AlertCircle, CheckCircle2 } from "@/components/icons";
import { SidebarNav } from "@/components/ui/sidebar-nav";
import type { CalendarTask } from "@/lib/jmap/types";
import type { TaskViewFilter } from "@/stores/task-store";
import { filterTasksForList } from "@/components/calendar/task-list-view";

interface TasksSidebarFiltersProps {
  tasks: CalendarTask[];
  /** Task lists the user unticked: their tasks count nowhere, as they show nowhere. */
  hiddenTaskListIds: string[];
  filter: TaskViewFilter;
  onFilterChange: (filter: TaskViewFilter) => void;
}

const ENTRIES: { filter: TaskViewFilter; icon: typeof ListTodo }[] = [
  { filter: "all", icon: ListTodo },
  { filter: "pending", icon: Circle },
  { filter: "overdue", icon: AlertCircle },
  { filter: "completed", icon: CheckCircle2 },
];

/**
 * The Tasks app's sidebar entries (#1698): the task list's filters as
 * places, each with the number of tasks it lists, in the shape of the
 * contacts sidebar's "All contacts".
 */
export function TasksSidebarFilters({ tasks, hiddenTaskListIds, filter, onFilterChange }: TasksSidebarFiltersProps) {
  const t = useTranslations("calendar");
  const counts = useMemo(() => {
    const result = {} as Record<TaskViewFilter, number>;
    for (const { filter: f } of ENTRIES) result[f] = filterTasksForList(tasks, hiddenTaskListIds, f).length;
    return result;
  }, [tasks, hiddenTaskListIds]);

  return (
    <SidebarNav
      label={t("tasks.label")}
      className="mb-3"
      data-testid="tasks-sidebar-filters"
      current={filter}
      onSelect={(id) => onFilterChange(id as TaskViewFilter)}
      groups={[{
        id: "filters",
        items: ENTRIES.map(({ filter: f, icon: Icon }) => {
          const count = counts[f];
          const overdue = f === "overdue" && count > 0;
          return {
            id: f,
            label: t(`tasks.filter_${f}`),
            icon: <Icon className="xs-ic" data-tone={overdue && f !== filter ? "bad" : undefined} aria-hidden />,
            count,
            countTone: overdue ? "bad" as const : "muted" as const,
          };
        }),
      }]}
    />
  );
}
