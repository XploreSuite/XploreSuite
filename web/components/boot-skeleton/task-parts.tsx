/**
 * Skeleton parts shared by the calendar and Tasks page skeletons, drawn with
 * the component library's own classes so they look like the loaded screens
 * in every theme: the task toolbar (TaskToolbar: ListBar, SegmentedControl,
 * Button), the quick add (TaskQuickInput) and the rows (TaskRow, TaskCheck)
 * of TaskListView, and the small pieces of the page toolbars and sidebars
 * (icon slots, words, placeholder lines). Everything here is decorative:
 * the region around it is aria-hidden and says it is loading.
 */
import type { ReactNode } from "react";
import { Plus, type AppIcon } from "@/components/icons";
import { cn } from "@/lib/cn";
import { Skeleton } from "@/components/ui/skeleton";
import { Text, type TextSize, type TextWeight } from "@/components/ui/text";
import { repeat, textWidth } from "./kit";

/** A library skeleton bar `h` px high, `w` wide. */
export function SkLine({ w, h = 10, className }: { w: string; h?: number; className?: string }) {
  return <Skeleton className={cn("block", className)} style={{ width: w, height: h }} />;
}

/** A library skeleton box (a button's or a field's place). */
export function SkBox({ w, h, round = false, className }: { w: number | string; h: number | string; round?: boolean; className?: string }) {
  return <Skeleton shape={round ? "avatar" : "block"} className={className} style={{ width: w, height: h }} />;
}

/** A word when the caller has it, else a placeholder bar as wide as a short one. */
export function Word({ text, w, size, weight, className }: { text?: string; w: string; size?: TextSize; weight?: TextWeight; className?: string }) {
  return text ? (
    <Text size={size} weight={weight} truncate className={className}>
      {text}
    </Text>
  ) : (
    <SkLine w={w} className={className} />
  );
}

/**
 * The place of an icon button: a 32px slot (ToolbarButton) or the phone's
 * 44px one (IconButton icon-lg), with the icon in the muted tone.
 */
export function IconSlot({ icon: Icon, phone = false, className }: { icon: AppIcon; phone?: boolean; className?: string }) {
  return (
    <span className={cn("flex items-center justify-center shrink-0", phone ? "h-11 w-11" : "h-8 w-8", className)}>
      <Icon className="xs-ic" data-size={phone ? "lg" : "sm"} data-tone="muted" aria-hidden="true" />
    </span>
  );
}

/** A small secondary button (Today, the view menu): the library button look, drawn as plain markup. */
export function ButtonSlot({ className, children }: { className?: string; children?: ReactNode }) {
  return (
    <span className={cn("xs-btn shrink-0", className)} data-variant="secondary" data-size="sm">
      {children}
    </span>
  );
}

/**
 * TaskToolbar's filter (SegmentedControl size sm), "all" checked: the
 * filter starts at "all" on every load (stores/task-store.ts).
 */
export function TaskFilterSkeleton({ labels, className }: { labels?: readonly string[]; className?: string }) {
  return (
    <span className={cn("xs-seg", className)} data-size="sm">
      {repeat(4, (i) => (
        <span role="radio" aria-checked={i === 0} className="xs-seg-item">
          {labels ? labels[i] : <SkLine w="2.25rem" h={8} />}
        </span>
      ))}
    </span>
  );
}

/** TaskToolbar: the filter, and the create button where the page shows it. */
export function TaskToolbarSkeleton({
  filters,
  newTask,
  showCreate = false,
  className,
}: {
  filters?: readonly string[];
  newTask?: string;
  showCreate?: boolean;
  className?: string;
}) {
  return (
    <div className={cn("xs-list-bar flex items-center gap-2 px-4 min-h-14 box-content flex-wrap", className)}>
      <TaskFilterSkeleton labels={filters} />
      <div className="flex-1" />
      {showCreate ? (
        newTask ? (
          <span className="xs-btn" data-variant="primary" data-size="sm">
            <Plus className="xs-ic" aria-hidden="true" />
            {newTask}
          </span>
        ) : (
          <SkBox w="6.5rem" h="var(--xs-ui-btn-h-sm)" />
        )
      ) : null}
    </div>
  );
}

/** TaskListView: the quick add, then rows of tasks (a round tick, a title and its date line). */
export function TaskListBodySkeleton({ quickAdd, rows = 8 }: { quickAdd?: string; rows?: number }) {
  return (
    <>
      <div className="xs-list-bar px-4 py-2">
        <div className="flex items-center gap-2">
          <Plus className="xs-ic" data-tone="muted" aria-hidden="true" />
          {quickAdd ? (
            <Text size="sm" tone="muted" truncate className="leading-normal">
              {quickAdd}
            </Text>
          ) : (
            <SkLine w="10rem" />
          )}
        </div>
      </div>
      <div>
        {repeat(rows, (i) => (
          <div className="xs-task-row flex items-start gap-3 px-4 py-3">
            <span className="xs-task-skel-check mt-0.5" />
            <div className="flex-1 min-w-0">
              <span className="flex items-center h-5">
                <SkLine w={textWidth(i, 25, 35)} h={12} />
              </span>
              <span className="flex items-center h-4 mt-0.5">
                <SkLine w="6rem" h={8} />
              </span>
            </div>
          </div>
        ))}
      </div>
    </>
  );
}

/** The phone's floating create button (the library FAB, folded to its icon). */
export function FabSkeleton() {
  return (
    <span className="xs-btn xs-fab desk:hidden" data-variant="primary" data-size="lg" data-folded="">
      <Plus className="xs-ic" data-size="lg" aria-hidden="true" />
    </span>
  );
}
