/**
 * The Tasks app (/tasks, #1698) as a skeleton: the sidebar with its filters
 * and task lists, the toolbar and the task list, in the component library's
 * looks (./task-parts). The layout mirrors the real components (components/calendar/calendar-app.tsx in its tasks surface,
 * calendar-sidebar-header.tsx, tasks-sidebar-filters.tsx,
 * calendar-sidebar-panel.tsx, calendar-toolbar.tsx, task-list-view.tsx).
 */
import { AlertCircle, CheckCircle2, ChevronDown, Circle as CircleIcon, ListTodo, Menu, MoreVertical, Plus } from "@/components/icons";
import { repeat, textWidth } from "./kit";
import { FabSkeleton, IconSlot, SkBox, SkLine, TaskListBodySkeleton, TaskToolbarSkeleton, Word } from "./task-parts";
import { AppShellSkeleton, type RailLabels } from "./shell";

export interface TasksSkeletonText {
  /** sidebar.tasks: the app's name, in the sidebar and the toolbar. */
  title?: string;
  /** calendar.tasks.filter_all, _pending, _overdue, _completed (the sidebar's order). */
  filters?: [string, string, string, string];
  /** calendar.tasks.quick_add_placeholder */
  quickAdd?: string;
}

export interface TasksSkeletonProps {
  /** common.loading */
  label?: string;
  labels?: RailLabels;
  text?: TasksSkeletonText;
}

const FILTER_ICONS = [ListTodo, CircleIcon, AlertCircle, CheckCircle2];

/** The skeleton's words from translators for the "calendar" and "sidebar" namespaces. */
export function tasksSkeletonText(t: (key: string) => string, tSidebar: (key: string) => string): TasksSkeletonText {
  return {
    title: tSidebar("tasks"),
    filters: [t("tasks.filter_all"), t("tasks.filter_pending"), t("tasks.filter_overdue"), t("tasks.filter_completed")],
    quickAdd: t("tasks.quick_add_placeholder"),
  };
}

/** The inline sidebar of a desktop: header, filters (SidebarNav) and one section of task lists. */
function SidebarSkeleton({ text }: { text?: TasksSkeletonText }) {
  return (
    <div className="hidden lg:flex lg:boot-cal-collapsed:hidden flex-shrink-0">
      {/* Shown and hidden by this wrapper, not the pane: display.css lets a library class's plain and breakpoint display win over a custom variant (lg:boot-cal-collapsed:hidden). */}
      <div
        data-surface="surface2"
        className="xs-pane flex flex-col border-e overflow-hidden flex-shrink-0"
        style={{ width: "var(--boot-cal-sidebar-w, 256px)" }}
      >
        <div data-surface="none" className="xs-pane px-3 h-14 box-content border-b flex items-center justify-between flex-shrink-0">
          <Word text={text?.title} w="4rem" size="sm" weight="semibold" />
          <IconSlot icon={Plus} />
        </div>
        <div className="flex-1 overflow-hidden py-1">
          {/* TasksSidebarFilters: the library SidebarNav; the filter starts at "all" on every load (stores/task-store.ts). */}
          <div className="xs-sidenav mb-3">
            <div className="xs-sidenav-group">
              <div className="xs-sidenav-list">
                <div>
                  {FILTER_ICONS.map((Icon, i) => (
                    <span key={i} className="xs-sidenav-item" aria-current={i === 0 ? "page" : undefined}>
                      <Icon className="xs-ic" aria-hidden="true" />
                      <span className="xs-sidenav-lbl">{text?.filters?.[i] ?? <SkLine w="3.5rem" />}</span>
                    </span>
                  ))}
                </div>
              </div>
            </div>
          </div>
          <div className="mt-4">
            <div className="flex items-center gap-1 px-3 h-8">
              <ChevronDown className="xs-ic" data-size="xs" data-tone="muted" aria-hidden="true" />
              <SkLine w="4rem" h={8} />
            </div>
            {repeat(3, (i) => (
              <div className="flex items-center gap-2 ps-5 pe-3 min-h-8 pointer-coarse:min-h-11" style={{ paddingBlock: "var(--density-sidebar-py, 4px)" }}>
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

/** CalendarToolbar with a title and no dates or views; the phone's has one row. */
function ToolbarSkeleton({ text }: { text?: TasksSkeletonText }) {
  return (
    <>
      <div data-window-row-right="" className="xs-pane hidden desk:flex items-center gap-1 px-3 h-14 box-content border-b flex-shrink-0">
        <IconSlot icon={Menu} className="me-1" />
        <IconSlot icon={Plus} className="lg:hidden lg:boot-cal-collapsed:flex" />
        <span className="flex items-center ms-2 h-6 min-w-0">
          <Word text={text?.title} w="5rem" size="md" weight="semibold" />
        </span>
        <div className="flex-1" />
        <IconSlot icon={MoreVertical} />
      </div>
      <div className="xs-pane desk:hidden border-b">
        <div className="flex flex-wrap items-center gap-1 px-2 py-2">
          <IconSlot icon={Menu} phone className="-ms-1" />
          <span className="flex flex-1 items-center justify-center h-5 min-w-0">
            <Word text={text?.title} w="4rem" size="sm" weight="semibold" />
          </span>
          {/* PhoneHeaderActions: the shell's menu (the account avatar is the suite bar's). */}
          <div className="flex items-center gap-1 flex-shrink-0 ms-auto">
            <IconSlot icon={MoreVertical} phone />
          </div>
        </div>
      </div>
    </>
  );
}

/** TaskListView, with the phone's TaskToolbar (filters) above it. */
function ListSkeleton({ text }: { text?: TasksSkeletonText }) {
  return (
    <div className="xs-pane flex flex-col flex-1 min-h-0 overflow-hidden">
      <TaskToolbarSkeleton className="desk:hidden" />
      <TaskListBodySkeleton quickAdd={text?.quickAdd} />
    </div>
  );
}

/** The list area alone, for the loaded page while its task lists load. */
export function TasksListSkeleton({ label, text }: { label?: string; text?: TasksSkeletonText }) {
  return (
    <div className="relative flex min-h-0 flex-1 flex-col overflow-hidden" aria-busy="true">
      {label ? <span role="status" className="sr-only">{label}</span> : null}
      <div aria-hidden="true" className="flex flex-1 min-h-0">
        <ListSkeleton text={text} />
      </div>
    </div>
  );
}

/** The Tasks page's own content: everything in the row next to the rail. */
export function TasksSkeletonBody({ embedded = false, text }: { embedded?: boolean; text?: TasksSkeletonText }) {
  return (
    // Under Mountain View the content is one rounded card (app/globals.css [data-mv-card]), as in calendar-app.
    <div aria-hidden="true" className="flex flex-col flex-1 min-w-0 min-h-0" data-embedded={embedded ? "" : undefined} data-mv-card={embedded ? undefined : ""}>
      <div className="flex flex-1 min-w-0 min-h-0">
        <SidebarSkeleton text={text} />
        <div className="flex flex-col flex-1 min-w-0 min-h-0">
          <ToolbarSkeleton text={text} />
          <div className="relative flex flex-1 overflow-hidden isolate">
            <ListSkeleton text={text} />
            <FabSkeleton />
          </div>
        </div>
      </div>
    </div>
  );
}

/** Skeleton of the Tasks page. */
export function TasksSkeleton({ label, labels, text }: TasksSkeletonProps) {
  return (
    <AppShellSkeleton
      surface="tasks"
      label={label}
      labels={labels}
      active="tasks"
      rowClassName="desk:mv:mb-4 desk:mv:mx-4"
    >
      <TasksSkeletonBody text={text} />
    </AppShellSkeleton>
  );
}
