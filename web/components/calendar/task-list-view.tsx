"use client";

import { useMemo, useCallback, useId, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { parseISO, isBefore } from "date-fns";
import { displayNow, isDisplayToday, isDisplayTomorrow } from "@/lib/timezone";
import { Flag, CalendarDays, ListTodo, Plus } from "@/components/icons";
import { cn } from "@/lib/utils";
import { Chip } from "@/components/ui/chip";
import { EmptyState } from "@/components/ui/empty-state";
import { ListBar } from "@/components/ui/list-bar";
import { SwatchDot } from "@/components/ui/swatch-dot";
import { TaskCheck, TaskQuickInput, TaskRow, TaskRowMain, TaskTitle } from "@/components/ui/tasks";
import { Text, type TextTone } from "@/components/ui/text";
import type { CalendarTask, Calendar } from "@/lib/jmap/types";
import type { TaskViewFilter } from "@/stores/task-store";
import { useSettingsStore } from "@/stores/settings-store";
import { useCalendarStore } from "@/stores/calendar-store";
import { useDisplayDateFormatter } from "@/hooks/use-display-date-formatter";
import { useCvdColor } from "@/hooks/use-cvd-color";
import { useCollectionNames } from "@/hooks/use-collection-names";
import { parseTaskDue } from "@/lib/task-due-parser";
import { asListedTask } from "@/lib/calendar-tasks";
import { useContextMenu } from "@/hooks/use-context-menu";
import { TaskContextMenu, type TaskDueChoice } from "./task-context-menu";
import { nestTasks } from "@/lib/task-subtasks";

interface TaskListViewProps {
  tasks: CalendarTask[];
  calendars: Calendar[];
  filter: TaskViewFilter;
  onSelectTask: (task: CalendarTask) => void;
  onToggleComplete: (task: CalendarTask) => void;
  selectedTaskId?: string | null;
  /** `due`: the date read from the end of the title (yyyy-MM-dd), or null. */
  onQuickCreate?: (title: string, due: string | null) => void;
  /** Right-click Delete and the Del key (pim-p3-10). */
  onDeleteTask?: (task: CalendarTask) => void;
  onSetDue?: (task: CalendarTask, choice: TaskDueChoice) => void;
  /** The lists a task can be moved to. */
  moveLists?: Calendar[];
  onMoveTask?: (task: CalendarTask, calendarId: string) => void;
  /** Right-click "Add subtask…" (#1048). */
  onAddSubtask?: (parent: CalendarTask) => void;
}

// A subtask's row starts further in, one step per level, up to four.
const DEPTH_INDENT = ["ps-4", "ps-10", "ps-16", "ps-[5.5rem]", "ps-28"];

/**
 * Where a new task goes (pim-8): the first task-only list, else the default
 * calendar, else the first one. `calendars` are the ones the user may write.
 * The user's own calendars of the active login come first: a colleague's
 * shared list or another login's is never picked over them.
 */
export function defaultTaskList(calendars: Calendar[], activeAccountId?: string | null): Calendar | undefined {
  const pick = (list: Calendar[]) => list.find((c) => c.isTasksOnly) ?? list.find((c) => c.isDefault) ?? list[0];
  // With several accounts every calendar names its login: the one on screen counts as the user's own (pim-p2-4).
  const own = (c: Calendar) => !c.isShared && (!c.localAccountId || (!!activeAccountId && c.localAccountId === activeAccountId));
  return pick(calendars.filter(own)) ?? pick(calendars);
}

/**
 * The task lists the tasks view offers (pim-1): every task-only calendar,
 * every calendar that holds a task and every calendar made to take tasks
 * (still empty, #1595), in the calendars' order.
 */
export function taskListsOf(calendars: Calendar[], tasks: CalendarTask[]): Calendar[] {
  const holding = new Set(tasks.flatMap((task) => Object.keys(task.calendarIds ?? {})));
  return calendars.filter((c) => c.isTasksOnly || c.takesTasks || holding.has(c.id));
}

/**
 * "Add a task…": reads a date at the end of the title (pim-24) and shows it
 * as a chip before the task is made; the chip's × keeps the words in the
 * title instead.
 */
function QuickAddTask({ onQuickCreate }: { onQuickCreate: (title: string, due: string | null) => void }) {
  const t = useTranslations("calendar");
  const tUx = useTranslations("ux_pim_calendar");
  const locale = useLocale();
  const { dateTime: formatDate } = useDisplayDateFormatter();
  const dueId = useId();
  const [title, setTitle] = useState("");
  // The text whose date the user turned down with the chip's ×.
  const [declined, setDeclined] = useState<string | null>(null);
  const parsed = useMemo(
    () => (title.trim() && title !== declined ? parseTaskDue(title, locale, displayNow()) : null),
    [title, declined, locale],
  );

  const submit = () => {
    const trimmed = title.trim();
    if (!trimmed) return;
    if (parsed) onQuickCreate(parsed.title, parsed.due);
    else onQuickCreate(trimmed, null);
    setTitle("");
    setDeclined(null);
  };

  return (
    <ListBar className="px-4 py-2">
      <div className="flex items-center gap-2">
        <Plus className="xs-ic" data-tone="muted" aria-hidden="true" />
        <TaskQuickInput
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && title.trim()) submit();
          }}
          placeholder={t("tasks.quick_add_placeholder")}
          aria-label={t("tasks.quick_add_placeholder")}
          aria-describedby={parsed ? dueId : undefined}
        />
        {parsed && (
          <Chip
            id={dueId}
            data-testid="quick-task-due"
            size="sm"
            className="flex-shrink-0"
            icon={<CalendarDays className="xs-ic" aria-hidden="true" />}
            onRemove={() => setDeclined(title)}
            removeLabel={tUx("quick_task_due_remove", { words: parsed.matched })}
          >
            {tUx("quick_task_due", { date: formatDate(parseISO(parsed.due), { weekday: "short", month: "short", day: "numeric" }) })}
          </Chip>
        )}
      </div>
    </ListBar>
  );
}

function getTaskPriorityIcon(priority: number) {
  if (priority >= 1 && priority <= 4) return <Flag className="xs-ic" data-size="xs" data-tone="bad" />;
  if (priority === 5) return <Flag className="xs-ic" data-size="xs" data-tone="warn" />;
  if (priority >= 6 && priority <= 9) return <Flag className="xs-ic" data-size="xs" data-tone="muted" />;
  return null;
}

type FormatDate = ReturnType<typeof useDisplayDateFormatter>["dateTime"];

/** Done and cancelled tasks are never overdue (pim-p2-12); a task due today isn't yet. */
export function isTaskOverdue(task: Pick<CalendarTask, "due" | "progress">): boolean {
  if (!task.due || task.progress === "completed" || task.progress === "cancelled") return false;
  const dueDate = parseISO(task.due);
  return isBefore(dueDate, displayNow()) && !isDisplayToday(dueDate);
}

export function getDueDateLabel(due: string, showWithoutTime: boolean, t: ReturnType<typeof useTranslations>, timeFormat: string, formatDate: FormatDate, done = false): { label: string; tone: TextTone } {
  const dueDate = parseISO(due);
  const overdue = !done && isBefore(dueDate, displayNow()) && !isDisplayToday(dueDate);

  // A finished task's date is a fact, not a warning: plain date, grey.
  if (done) {
    const formatted = showWithoutTime
      ? formatDate(dueDate, { month: "short", day: "numeric" })
      : formatDate(dueDate, { month: "short", day: "numeric", hour: "numeric", minute: "2-digit", hour12: timeFormat === "12h" });
    return { label: formatted, tone: "muted" };
  }

  if (isDisplayToday(dueDate)) {
    return {
      label: t("tasks.due_today"),
      tone: "primary",
    };
  }
  if (isDisplayTomorrow(dueDate)) {
    return {
      label: t("tasks.due_tomorrow"),
      tone: "muted",
    };
  }
  if (overdue) {
    return {
      label: t("tasks.overdue"),
      tone: "bad",
    };
  }

  // In the app's language, like every other date (R10).
  const formatted = showWithoutTime
    ? formatDate(dueDate, { month: "short", day: "numeric" })
    : formatDate(dueDate, { month: "short", day: "numeric", hour: "numeric", minute: "2-digit", hour12: timeFormat === "12h" });

  return {
    label: formatted,
    tone: "muted",
  };
}

/**
 * The tasks the list shows, in its order: filtered by task list and status.
 * "All" is all of them. The lists are the tasks view's own (pim-1), not the
 * grid's calendar selection, which never holds a task-only list: a task
 * leaves the list only when the user unticks its list.
 */
export function filterTasksForList(
  tasks: CalendarTask[],
  hiddenTaskListIds: string[],
  filter: TaskViewFilter,
): CalendarTask[] {
  const hidden = new Set(hiddenTaskListIds);
  // A series is listed as its first open occurrence.
  let result = tasks.map(asListedTask).filter(task => {
    const calIds = Object.keys(task.calendarIds ?? {});
    return calIds.length === 0 || calIds.some(id => !hidden.has(id));
  });

  switch (filter) {
    case "pending":
      result = result.filter(task => task.progress === "needs-action" || task.progress === "in-process");
      break;
    case "completed":
      result = result.filter(task => task.progress === "completed");
      break;
    case "overdue":
      result = result.filter(isTaskOverdue);
      break;
  }

  // Sort: overdue first, then by due date (no due date last), then by priority
  result.sort((a, b) => {
    // Completed tasks at the bottom
    if (a.progress === "completed" && b.progress !== "completed") return 1;
    if (a.progress !== "completed" && b.progress === "completed") return -1;

    // Tasks with due dates before those without
    if (a.due && !b.due) return -1;
    if (!a.due && b.due) return 1;
    if (a.due && b.due) {
      const dateCompare = new Date(a.due).getTime() - new Date(b.due).getTime();
      if (dateCompare !== 0) return dateCompare;
    }

    // Higher priority first (lower number = higher priority, but 0 = no priority goes last)
    const aPri = a.priority || 10;
    const bPri = b.priority || 10;
    return aPri - bPri;
  });

  return result;
}

export function TaskListView({
  tasks,
  calendars,
  filter,
  onSelectTask,
  onToggleComplete,
  selectedTaskId,
  onQuickCreate,
  onDeleteTask,
  onSetDue,
  moveLists,
  onMoveTask,
  onAddSubtask,
}: TaskListViewProps) {
  const shownName = useCollectionNames();
  const t = useTranslations("calendar");
  const paint = useCvdColor();
  const timeFormat = useSettingsStore((s) => s.timeFormat);
  const hiddenTaskListIds = useCalendarStore((s) => s.hiddenTaskListIds);
  const { dateTime: formatDate } = useDisplayDateFormatter();

  const filteredTasks = useMemo(
    () => filterTasksForList(tasks, hiddenTaskListIds, filter),
    [tasks, hiddenTaskListIds, filter],
  );
  // Subtasks right under their parent (#1048).
  const rows = useMemo(() => nestTasks(filteredTasks), [filteredTasks]);

  const handleToggle = useCallback((e: React.MouseEvent, task: CalendarTask) => {
    e.stopPropagation();
    onToggleComplete(task);
  }, [onToggleComplete]);

  const rawTask = useCallback((task: CalendarTask) => tasks.find((x) => x.id === task.id) ?? task, [tasks]);

  const { contextMenu, openContextMenu, closeContextMenu, menuRef } = useContextMenu<CalendarTask>();
  const menuTask = contextMenu.data ? rawTask(contextMenu.data) : null;

  // Del on a task (its row has the focus) deletes it, as in Mail and Contacts.
  const handleRowKeyDown = (e: React.KeyboardEvent, task: CalendarTask) => {
    if (e.key !== "Delete" || e.altKey || e.ctrlKey || e.metaKey || e.shiftKey || !onDeleteTask) return;
    e.preventDefault();
    e.stopPropagation();
    onDeleteTask(rawTask(task));
  };

  if (filteredTasks.length === 0) {
    return (
      <div className="flex flex-col flex-1">
        {onQuickCreate && <QuickAddTask onQuickCreate={onQuickCreate} />}
        <EmptyState icon={ListTodo} title={t("tasks.no_tasks")} className="flex-1" />
      </div>
    );
  }

  return (
    <div className="flex-1 overflow-y-auto max-md:pb-20">
      {onQuickCreate && <QuickAddTask onQuickCreate={onQuickCreate} />}
      <div>
        {rows.map(({ task, depth, parent }) => {
          const cal = calendars.find(c => task.calendarIds[c.id]);
          const isCompleted = task.progress === "completed";
          const priorityIcon = getTaskPriorityIcon(task.priority);
          const dueDateInfo = task.due ? getDueDateLabel(task.due, task.showWithoutTime, t, timeFormat, formatDate, task.progress === "completed" || task.progress === "cancelled") : null;

          return (
            <TaskRow
              key={task.id}
              selected={selectedTaskId === task.id}
              data-menu-row=""
              data-task-id={task.id}
              data-task-depth={depth}
              onClick={() => onSelectTask(rawTask(task))}
              onContextMenu={(e) => openContextMenu(e, task)}
              onKeyDown={(e) => handleRowKeyDown(e, task)}
              className={cn(
                "flex items-start gap-3 pe-4 py-3",
                DEPTH_INDENT[Math.min(depth, DEPTH_INDENT.length - 1)],
              )}
            >
              <TaskCheck
                done={isCompleted}
                onClick={(e) => handleToggle(e, task)}
                className="mt-0.5"
                label={isCompleted ? t("tasks.mark_incomplete") : t("tasks.mark_complete")}
              />

              {/* Content: a button, so Tab reaches the task and Enter opens it. */}
              <TaskRowMain onClick={(e) => { e.stopPropagation(); onSelectTask(rawTask(task)); }}>
                {parent && <span className="sr-only">{t("tasks.subtask_of", { title: parent.title || t("tasks.no_title") })}</span>}
                <span className="flex items-center gap-1.5">
                  <TaskTitle done={isCompleted} title={task.title || t("tasks.no_title")}>
                    {task.title || t("tasks.no_title")}
                  </TaskTitle>
                  {priorityIcon}
                </span>

                <span className="flex items-center gap-2 mt-0.5">
                  {dueDateInfo && (
                    <Text size="xs" tone={dueDateInfo.tone} className="flex items-center gap-1">
                      <CalendarDays className="xs-ic" data-size="xs" aria-hidden="true" />
                      {dueDateInfo.label}
                    </Text>
                  )}
                  {cal && (
                    <Text size="xs" tone="muted" className="flex items-center gap-1">
                      <SwatchDot color={paint(cal.color || "#3b82f6")} size="sm" />
                      {shownName.calendar(cal)}
                    </Text>
                  )}
                </span>
              </TaskRowMain>
            </TaskRow>
          );
        })}
      </div>
      {menuTask && (
        <TaskContextMenu
          task={menuTask}
          position={contextMenu.position}
          isOpen={contextMenu.isOpen}
          onClose={closeContextMenu}
          menuRef={menuRef}
          onOpen={() => onSelectTask(menuTask)}
          onToggleComplete={() => onToggleComplete(menuTask)}
          onSetDue={onSetDue ? (choice) => onSetDue(menuTask, choice) : undefined}
          lists={moveLists}
          onMoveTo={onMoveTask ? (calendarId) => onMoveTask(menuTask, calendarId) : undefined}
          onAddSubtask={onAddSubtask && (!moveLists || moveLists.some((list) => menuTask.calendarIds?.[list.id])) ? () => onAddSubtask(menuTask) : undefined}
          onDelete={onDeleteTask ? () => onDeleteTask(menuTask) : undefined}
        />
      )}
    </div>
  );
}
