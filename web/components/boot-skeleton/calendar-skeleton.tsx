/**
 * The calendar page as a skeleton: sidebar with the mini month, toolbar and
 * the grid of the view the URL or the last visit picked
 * (`data-boot-calendar-view`). Class lists mirror the real components
 * (components/calendar/calendar-app.tsx, calendar-toolbar.tsx,
 * mini-calendar.tsx, calendar-sidebar-panel.tsx and the views), and the
 * sizes the views measure at run time (hour rows, week rows, columns) come
 * from the `.sk-cal-*` rules in app/boot-skeleton.css.
 *
 * Dates, weekday names, hour labels and the title depend on the time zone,
 * the first day of the week, the time format and the language, so they are
 * placeholders; the icons are drawn for real.
 */
import type { ReactNode } from "react";
import {
  CalendarDays,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ListTodo,
  Menu,
  MoreVertical,
  Plus,
  Search,
  UnfoldVertical,
} from "@/components/icons";
import type { CalendarViewMode } from "@/stores/calendar-store";
import { cn } from "@/lib/cn";
import { Text } from "@/components/ui/text";
import { repeat, textWidth } from "./kit";
import { ButtonSlot, FabSkeleton, IconSlot, SkBox, SkLine, TaskListBodySkeleton, TaskToolbarSkeleton, Word } from "./task-parts";
import { AppShellSkeleton, type RailLabels } from "./shell";

export interface CalendarSkeletonProps {
  /** common.loading */
  label?: string;
  /** Rail labels for the phone bottom bar (sidebar.*). */
  labels?: RailLabels;
  /** The calendar's own words, translated by the caller. */
  text?: CalendarSkeletonText;
}

/**
 * Words of the calendar's chrome that are the same before and after the app
 * loads (they depend on the language only). Placeholders where one is missing.
 */
export interface CalendarSkeletonText {
  /** calendar.title: the sidebar's heading. */
  title?: string;
  /** calendar.views.today */
  today?: string;
  /** calendar.search.title: the search field's placeholder. */
  search?: string;
  /** calendar.views.<view>: the view menu button and the phone's pills. */
  views?: Record<CalendarViewMode, string>;
  /** calendar.tasks.label: the sidebar's tasks entry. */
  tasks?: string;
  /** calendar.tasks.filter_all, _pending, _completed, _overdue */
  taskFilters?: [string, string, string, string];
  /** calendar.tasks.create */
  newTask?: string;
  /** calendar.tasks.quick_add_placeholder */
  quickAdd?: string;
}

const MODES: CalendarViewMode[] = ["month", "week", "day", "agenda", "tasks"];

/** The skeleton's words from a translator for the "calendar" namespace. */
export function calendarSkeletonText(t: (key: string) => string): CalendarSkeletonText {
  return {
    title: t("title"),
    today: t("views.today"),
    search: t("search.title"),
    views: {
      month: t("views.month"),
      week: t("views.week"),
      day: t("views.day"),
      agenda: t("views.agenda"),
      tasks: t("views.tasks"),
    },
    tasks: t("tasks.label"),
    taskFilters: [t("tasks.filter_all"), t("tasks.filter_pending"), t("tasks.filter_completed"), t("tasks.filter_overdue")],
    newTask: t("tasks.create"),
    quickAdd: t("tasks.quick_add_placeholder"),
  };
}

/** Shown for the view on <html>. */
const VIEW_SHOWN: Record<CalendarViewMode, string> = {
  month: "hidden boot-cal-month:flex",
  week: "hidden boot-cal-week:flex",
  day: "hidden boot-cal-day:flex",
  agenda: "hidden boot-cal-agenda:flex",
  tasks: "hidden boot-cal-tasks:flex",
};

/** The view menu button's label for the view on <html>. */
const VIEW_LABEL: Record<CalendarViewMode, string> = {
  month: "hidden boot-cal-month:inline",
  week: "hidden boot-cal-week:inline",
  day: "hidden boot-cal-day:inline",
  agenda: "hidden boot-cal-agenda:inline",
  tasks: "hidden boot-cal-tasks:inline",
};

/** The phone's view pills (SegmentedControl) for the view on <html>: one per view, that view checked. */
const PILLS_SHOWN: Record<CalendarViewMode, string> = {
  month: "hidden boot-cal-month:block",
  week: "hidden boot-cal-week:block",
  day: "hidden boot-cal-day:block",
  agenda: "hidden boot-cal-agenda:block",
  tasks: "hidden boot-cal-tasks:block",
};

/** Tasks have no dates to step through and no events to search. */
const NOT_TASKS = "boot-cal-tasks:hidden";

/** A placeholder bar `bar` px high, centred in a line box of the given height class. */
function Line({ className, bar, w }: { className: string; bar: number; w: string }) {
  return (
    <span className={cn("flex items-center", className)}>
      <SkLine h={bar} w={w} />
    </span>
  );
}

/** The toolbar's title: a date range (a placeholder), or "Tasks" in the tasks view. */
function Title({ tasks, w }: { tasks?: string; w: string }) {
  return (
    <>
      <SkLine h={12} className={cn(tasks && "boot-cal-tasks:hidden")} w={w} />
      {tasks ? <span className="hidden boot-cal-tasks:inline truncate">{tasks}</span> : null}
    </>
  );
}

/**
 * The phone's view pills: the library SegmentedControl (block), `on` checked. The tasks pill shows only
 * when tasks are on: its wrapper is the plain span, as a custom variant cannot show a library element.
 */
function ViewPills({ on, views }: { on: CalendarViewMode; views?: Record<CalendarViewMode, string> }) {
  return (
    <span className="xs-seg" data-block="fit">
      {MODES.map((v) => {
        const item = (
          <span key={v} role="radio" aria-checked={v === on} className="xs-seg-item">
            {views ? views[v] : <SkLine h={8} w="2rem" />}
          </span>
        );
        return v === "tasks" ? (
          <span key={v} className="hidden boot-cal-tasks-on:contents">
            {item}
          </span>
        ) : (
          item
        );
      })}
    </span>
  );
}

/** CalendarToolbar: the 57px desktop and tablet row, the two-row phone header. */
function ToolbarSkeleton({ text }: { text?: CalendarSkeletonText }) {
  const views = text?.views;
  return (
    <>
      <div data-window-row-right="" className="xs-pane hidden desk:flex items-center gap-1 px-3 h-14 box-content border-b flex-shrink-0">
        <IconSlot icon={Menu} className="me-1" />
        {/* The sidebar's "+" stands in for this one while the sidebar shows. */}
        <IconSlot icon={Plus} className="lg:hidden lg:boot-cal-collapsed:flex" />
        <span className={cn("flex me-1", NOT_TASKS)}>
          <ButtonSlot>
            <Word text={text?.today} w="2.5rem" />
          </ButtonSlot>
        </span>
        <IconSlot icon={ChevronLeft} className={NOT_TASKS} />
        <IconSlot icon={ChevronRight} className={NOT_TASKS} />
        <Text size="md" weight="semibold" className="flex items-center ms-2 h-6 min-w-0">
          <Title tasks={views?.tasks} w="9rem" />
        </Text>
        <div className="flex-1" />
        {/* The library search field (SearchField, .xs-search), drawn as plain markup. */}
        <span className={cn("flex w-40 lg:w-56 xl:w-64 me-1 shrink-0", NOT_TASKS)}>
          <span className="xs-search flex-1" data-size="sm">
            <Search className="xs-ic" aria-hidden="true" />
            <span className="xs-input flex items-center w-full h-8 pe-8">
              {text?.search ? (
                <Text size="sm" tone="muted" truncate>
                  {text.search}
                </Text>
              ) : (
                <SkLine w="6rem" />
              )}
            </span>
            <span className="pointer-coarse:hidden"><kbd className="xs-kbd">/</kbd></span>
          </span>
        </span>
        <IconSlot icon={MoreVertical} />
        <ButtonSlot className="ms-1">
          {views ? MODES.map((v) => <span key={v} className={VIEW_LABEL[v]}>{views[v]}</span>) : <SkLine w="2.25rem" />}
          <ChevronDown className="xs-ic" data-size="xs" aria-hidden="true" />
        </ButtonSlot>
      </div>

      <div className="xs-pane desk:hidden border-b">
        <div className="flex flex-col gap-1 px-2 py-2">
          <div className="flex flex-wrap items-center gap-1">
            <IconSlot icon={Menu} phone className="-ms-1" />
            <IconSlot icon={ChevronLeft} phone className={NOT_TASKS} />
            {/* Below 400px the title takes a line of its own. */}
            <Text size="sm" weight="semibold" className="flex flex-1 items-center justify-center h-5 min-w-0 max-[25rem]:order-first max-[25rem]:basis-full max-[25rem]:ps-1 max-[25rem]:justify-start">
              <Title tasks={views?.tasks} w="5rem" />
            </Text>
            <IconSlot icon={ChevronRight} phone className={NOT_TASKS} />
            <span className={cn("flex items-center h-8 px-2.5 ms-0.5 shrink-0", NOT_TASKS)}>
              <Word text={text?.today} w="2.25rem" size="sm" weight="medium" />
            </span>
            {/* PhoneHeaderActions: the shell's menu (the account avatar is the suite bar's). */}
            <div className="flex items-center gap-1 flex-shrink-0 ms-auto">
              <IconSlot icon={MoreVertical} phone />
            </div>
          </div>
          <div className="flex items-center gap-1.5">
            <div className="flex-1 min-w-0">
              {MODES.map((v) => (
                <div key={v} className={PILLS_SHOWN[v]}>
                  <ViewPills on={v} views={views} />
                </div>
              ))}
            </div>
            <span className={cn("flex", NOT_TASKS)}>
              <span className="xs-btn" data-variant="secondary" data-size="lg" data-icon-only="">
                <Search className="xs-ic" aria-hidden="true" />
              </span>
            </span>
            <span className="xs-btn" data-variant="secondary" data-size="lg" data-icon-only="">
              <CalendarDays className="xs-ic" aria-hidden="true" />
            </span>
          </div>
        </div>
      </div>
    </>
  );
}

/** The inline sidebar of a desktop: header, mini month and calendar list. */
function SidebarSkeleton({ text }: { text?: CalendarSkeletonText }) {
  const weekNumberCell = <span className="hidden boot-cal-weeknums:block" />;
  const columns = "grid grid-cols-7 boot-cal-weeknums:grid-cols-[1.25rem_repeat(7,minmax(0,1fr))]";
  const chevron = "flex items-center justify-center h-8 w-8";
  return (
    <div className="hidden lg:flex lg:boot-cal-collapsed:hidden flex-shrink-0">
      {/* Shown and hidden by this wrapper, not the pane: display.css lets a library class's plain and breakpoint display win over a custom variant (lg:boot-cal-collapsed:hidden). */}
      <div
        data-surface="surface2"
        className="xs-pane flex flex-col border-e overflow-hidden flex-shrink-0"
        style={{ width: "var(--boot-cal-sidebar-w, 256px)" }}
      >
        {/* CalendarSidebarHeader */}
        <div className="px-3 h-14 box-content border-b flex items-center justify-between flex-shrink-0">
          <Word text={text?.title} w="4.5rem" size="sm" weight="semibold" />
          <IconSlot icon={Plus} />
        </div>
        <div className="flex-1 overflow-hidden py-3">
          {/* MiniCalendar */}
          <div className="px-3">
            <div className="flex items-center justify-between mb-2">
              <span className={chevron}>
                <ChevronLeft className="xs-ic" data-size="sm" data-tone="muted" aria-hidden="true" />
              </span>
              <span className="inline-flex items-center gap-1 h-7 px-2">
                <SkLine h={12} w="6.5rem" />
                <ChevronDown className="xs-ic" data-size="xs" data-tone="muted" aria-hidden="true" />
              </span>
              <span className={chevron}>
                <ChevronRight className="xs-ic" data-size="sm" data-tone="muted" aria-hidden="true" />
              </span>
            </div>
            <div className={columns}>
              {weekNumberCell}
              {repeat(7, () => (
                <Line className="justify-center h-[0.9375rem] my-1" bar={6} w="0.875rem" />
              ))}
            </div>
            {/* 4 to 6 weeks: as many as the month has (--boot-cal-mini-rows). */}
            <div className={cn(columns, "sk-cal-mini-days overflow-hidden auto-rows-[1.75rem] pointer-coarse:auto-rows-[2.75rem] items-center justify-items-center")}>
              {repeat(6, () => (
                <>
                  {weekNumberCell}
                  {repeat(7, () => <SkLine h={8} w="0.75rem" />)}
                </>
              ))}
            </div>
          </div>
          {/* CalendarSidebarPanel: one section of calendars. */}
          <div className="mt-4">
            {/* The tasks entry, when tasks are on. */}
            <div
              className="hidden boot-cal-tasks-on:flex items-center gap-2 px-3 mb-2 min-h-8 pointer-coarse:min-h-11"
              style={{ paddingBlock: "var(--density-sidebar-py, 4px)" }}
            >
              <ListTodo className="xs-ic" data-size="sm" data-tone="muted" aria-hidden="true" />
              <Word text={text?.tasks} w="3rem" size="sm" />
            </div>
            {/* A section header, its add button taking the row to 32px. */}
            <div className="flex items-center gap-1 px-3 h-8">
              <ChevronDown className="xs-ic" data-size="xs" data-tone="muted" aria-hidden="true" />
              <SkLine h={8} w="4rem" />
            </div>
            {repeat(4, (i) => (
              <div
                className="flex items-center gap-2 ps-5 pe-3 min-h-8 pointer-coarse:min-h-11"
                style={{ paddingBlock: "var(--density-sidebar-py, 4px)" }}
              >
                <SkBox w={14} h={14} />
                <SkLine w={textWidth(i, 30, 35)} />
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

/**
 * The hour labels down the gutter, one per hour row. Each sits centred on
 * its row's top line; a range that starts later than midnight labels its
 * first hour inside the row instead (calendar-week-view.tsx). The gutter
 * stops short of the last line, which has no label.
 */
function HourGutter({ className, labelW }: { className: string; labelW: string }) {
  return (
    <div className={cn("xs-pane relative flex-shrink-0 h-[calc(100%-5px)] overflow-hidden", className)}>
      {repeat(24, (i) => (
        <div className="sk-cal-hour relative">
          <SkLine
            h={8}
            className={cn("absolute end-2", i === 0 ? "sk-cal-first-label top-1.5" : "top-0 -translate-y-1/2")}
            w={labelW}
          />
        </div>
      ))}
    </div>
  );
}

/** The all-hours toggle in the gutter's header cell, while the hours are limited. */
function HoursToggle({ className }: { className: string }) {
  return (
    <div className={cn("flex items-end justify-center pb-1 flex-shrink-0", className)}>
      <span className="sk-cal-hours-toggle flex items-center justify-center p-1">
        <UnfoldVertical className="xs-ic" data-size="xs" data-tone="muted" aria-hidden="true" />
      </span>
    </div>
  );
}

/** The weekday and date of a column header. */
function DayHead({ className, date }: { className?: string; date: string }) {
  return (
    <>
      <Line className={cn("h-[1.03125rem]", className)} bar={8} w="1.5rem" />
      <Line className={cn("justify-center", date)} bar={14} w="1.125rem" />
    </>
  );
}

/** CalendarWeekView: gutter, one column per day, hour rows that fill the pane. */
function WeekSkeleton({ className }: { className: string }) {
  return (
    <div aria-hidden="true" className={cn("sk-cal-view sk-cal-week flex-col flex-1 min-h-0 min-w-0 overflow-hidden", className)}>
      <div className="xs-pane relative z-10 flex flex-shrink-0 border-b">
        <HoursToggle className="w-14 max-md:w-10" />
        <div className="sk-cal-cols grid border-s">
          {repeat(8, () => (
            <div className="flex flex-col items-center gap-0.5 pt-2 pb-1.5 border-e">
              <DayHead date="w-10 h-10 max-md:w-8 max-md:h-8" />
            </div>
          ))}
        </div>
      </div>
      <div className="sk-cal-hours flex flex-shrink-0">
        <HourGutter className="w-14 max-md:w-10" labelW="1.5rem" />
        <div className="sk-cal-cols relative grid h-full border-s">
          {repeat(8, () => <div className="sk-cal-slots border-e" />)}
        </div>
      </div>
    </div>
  );
}

/** CalendarDayView: the same grid with one wide column. */
function DaySkeleton({ className }: { className: string }) {
  return (
    <div aria-hidden="true" className={cn("sk-cal-view sk-cal-day flex-col flex-1 min-h-0 min-w-0 overflow-hidden", className)}>
      <div className="xs-pane relative z-10 flex flex-shrink-0 border-b">
        <HoursToggle className="w-16 max-md:w-10" />
        <div className="flex flex-col flex-1 min-w-0 items-start gap-0.5 px-3 max-md:px-2 pt-2 pb-1.5 border-e">
          <DayHead className="w-10 justify-center" date="w-10 h-10" />
        </div>
      </div>
      <div className="sk-cal-hours flex flex-shrink-0">
        <HourGutter className="w-16 max-md:w-10" labelW="1.75rem" />
        <div className="sk-cal-slots relative flex-1 h-full border-e" />
      </div>
    </div>
  );
}

/** CalendarMonthView: weekday header and six week rows filling the pane. */
function MonthSkeleton({ className }: { className: string }) {
  const cell = "border-e last:border-e-0";
  return (
    <div aria-hidden="true" className={cn("sk-cal-view sk-cal-month flex-col flex-1 min-h-0 min-w-0 overflow-hidden", className)}>
      <div className="grid grid-cols-7 flex-shrink-0 border-b">
        {repeat(7, () => (
          <div className={cn(cell, "flex justify-center py-2 max-md:py-1.5")}>
            <Line className="h-4 max-md:h-[1.03125rem]" bar={8} w="1.5rem" />
          </div>
        ))}
      </div>
      {repeat(6, () => (
        <div className="sk-cal-month-week grid grid-cols-7 flex-shrink-0 border-b">
          {repeat(7, () => (
            <div className={cn(cell, "p-1")}>
              <Line className="justify-center h-6 max-md:h-7" bar={10} w="0.875rem" />
            </div>
          ))}
        </div>
      ))}
    </div>
  );
}

/** CalendarAgendaView: the range line, then day rows with their events. */
function AgendaSkeleton({ className }: { className: string }) {
  return (
    <div aria-hidden="true" className={cn("flex-col flex-1 min-h-0 overflow-hidden", className)}>
      <div className="flex justify-center px-4 py-2">
        <Line className="h-6" bar={10} w="7rem" />
      </div>
      {repeat(6, (i) => (
        <div className="flex items-start gap-2 px-2 sm:px-4 py-1.5 border-b">
          <div className="flex items-center gap-2 w-24 sm:w-32 flex-shrink-0 py-1.5">
            <Line className="justify-center w-9 h-9 flex-shrink-0" bar={14} w="1.125rem" />
            <SkLine h={8} w="2.5rem" />
          </div>
          <div className="flex-1 min-w-0 py-0.5">
            {repeat(1 + (i % 2), (j) => (
              <div className="flex items-start gap-3 px-2" style={{ paddingBlock: "var(--density-item-py)" }}>
                <Line className="w-28 sm:w-32 h-5 flex-shrink-0" bar={10} w="5.5rem" />
                <SkBox w={9} h={9} round className="mt-[5.5px]" />
                <Line className="flex-1 min-w-0 h-5" bar={12} w={textWidth(i * 2 + j, 30, 40)} />
              </div>
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}

/** The tasks view: TaskToolbar and TaskListView (./task-parts, shared with the Tasks page). */
function TasksSkeleton({ className, text }: ViewProps) {
  return (
    <div aria-hidden="true" className={cn("xs-pane flex-col flex-1 min-h-0 overflow-hidden", className)}>
      <TaskToolbarSkeleton filters={text?.taskFilters} newTask={text?.newTask} showCreate />
      <TaskListBodySkeleton quickAdd={text?.quickAdd} />
    </div>
  );
}

interface ViewProps {
  className: string;
  text?: CalendarSkeletonText;
}

const VIEWS: Record<CalendarViewMode, (props: ViewProps) => ReactNode> = {
  month: MonthSkeleton,
  week: WeekSkeleton,
  day: DaySkeleton,
  agenda: AgendaSkeleton,
  tasks: TasksSkeleton,
};

/**
 * The grid of a calendar view where calendar-app's renderView() puts it.
 * With `view` it draws that one (the loaded page while its calendars load,
 * with `label` as its status); without, the one `data-boot-calendar-view`
 * names.
 */
export function CalendarViewSkeleton({
  view,
  label,
  text,
}: {
  view?: CalendarViewMode;
  label?: string;
  text?: CalendarSkeletonText;
}) {
  return (
    <div className="relative flex min-h-0 flex-1 flex-col overflow-hidden" data-calendar-view-skeleton={view ?? ""} aria-busy="true">
      {label ? <span role="status" className="sr-only">{label}</span> : null}
      {view
        ? VIEWS[view]({ className: "flex", text })
        : (Object.keys(VIEWS) as CalendarViewMode[]).map((v) => {
            const View = VIEWS[v];
            return <View key={v} className={VIEW_SHOWN[v]} text={text} />;
          })}
    </div>
  );
}

/**
 * The calendar page's own content: everything in the row next to the rail.
 * `embedded` is the variant drawn inside a Pro pane (useIsEmbedded()), which
 * has no rail, no Mountain View shell and fills its pane (h-full). Pro runs
 * on desktops only, so the breakpoints pick the desktop layout there too.
 */
export function CalendarSkeletonBody({ embedded = false, text }: { embedded?: boolean; text?: CalendarSkeletonText }) {
  return (
    // Under Mountain View the content is one rounded card (app/globals.css [data-mv-card]), as in calendar-app.
    <div aria-hidden="true" className="flex flex-col flex-1 min-w-0 min-h-0" data-embedded={embedded ? "" : undefined} data-mv-card={embedded ? undefined : ""}>
      <div className="flex flex-1 min-w-0 min-h-0">
        <SidebarSkeleton text={text} />
        <div className="flex flex-col flex-1 min-w-0 min-h-0">
          <ToolbarSkeleton text={text} />
          <div className="relative flex flex-1 overflow-hidden isolate">
            <div className="flex flex-1 min-w-0">
              <CalendarViewSkeleton text={text} />
            </div>
            {/* The floating create button of a phone. */}
            <FabSkeleton />
          </div>
        </div>
      </div>
    </div>
  );
}

/** Skeleton of the calendar page. */
export function CalendarSkeleton({ label, labels, text }: CalendarSkeletonProps) {
  return (
    <AppShellSkeleton
      surface="calendar"
      label={label}
      labels={labels}
      active="calendar"
      rowClassName="desk:mv:mb-4 desk:mv:mx-4"
    >
      <CalendarSkeletonBody text={text} />
    </AppShellSkeleton>
  );
}
