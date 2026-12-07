import {
  ArrowUpDown,
  FolderOpen,
  HardDrive,
  LayoutGrid,
  LayoutList,
  Menu,
  MoreVertical,
  PanelRight,
  Plus,
  RefreshCw,
  Search,
  Trash2,
  X,
} from "@/components/icons";
import { FILE_LIST_COLUMNS } from "@/components/files/file-list-layout";
import { cn } from "@/lib/cn";
import { Bar, Block, Circle, repeat, textWidth } from "./kit";
import { MV_CARD_ROW } from "./contacts-skeleton";
import { AppShellSkeleton, type RailLabels } from "./shell";
import { PhoneActionsSkeleton, SearchFieldSkeleton, ToolIcon } from "./toolbar-skeleton";

export interface FilesSkeletonProps {
  /** common.loading */
  label?: string;
  /** Rail labels for the phone bottom bar (sidebar.*). */
  labels?: RailLabels;
}

/** files-sidebar.tsx rowStyle(0): the density's padding, 8px at the start. */
const SIDEBAR_ROW = { paddingBlock: "var(--density-sidebar-py, 4px)", paddingInlineStart: "8px" } as const;
/** An unticked SelectBox (file-views.tsx: ItemCheck, the library checkbox). */
function SelectBox({ className }: { className?: string }) {
  return (
    <span className={cn("flex shrink-0", className)}>
      <span className="xs-checkbox" />
    </span>
  );
}
/** A row's or tile's ⋮ button (IconButton icon-sm, tone muted). */
function MoreButton({ className }: { className?: string }) {
  return (
    <span className={cn("grid place-items-center w-8 h-8 shrink-0", className)}>
      <MoreVertical className="xs-ic" data-size="sm" data-tone="muted" />
    </span>
  );
}

/**
 * The list view (FileListView): the column header and h-10 rows on the
 * shared column grid; a phone with a touch screen gets the taller two-line
 * rows without a select column.
 */
function FileListSkeleton({ className }: { className?: string }) {
  return (
    <div aria-hidden="true" data-testid="files-list-skeleton" className={cn("xs-text", className)} data-size="md">
      <div className={cn("xs-list-bar", FILE_LIST_COLUMNS, "px-4 h-9")} data-tone="head">
        <div className="flex items-center">
          <SelectBox />
        </div>
        <Bar className="h-2.5" w="2.5rem" />
        <div className="hidden md:block">
          <Bar className="h-2.5" w="3.5rem" />
        </div>
        <div className="hidden sm:flex justify-end">
          <Bar className="h-2.5" w="2rem" />
        </div>
        <div className="w-[4.75rem]" />
      </div>
      {repeat(18, (i) => (
        <div className={cn("xs-fileitem", FILE_LIST_COLUMNS, "px-4 h-10 max-md:pointer-coarse:h-auto max-md:pointer-coarse:min-h-[52px] max-md:pointer-coarse:py-1.5")} data-kind="row">
          <div className={"flex items-center max-md:pointer-coarse:hidden"}>
            <SelectBox className="opacity-0 pointer-coarse:opacity-100" />
          </div>
          <div className={"flex items-center gap-3 min-w-0 max-md:pointer-coarse:col-span-2"}>
            <Block className="xs-file-thumb w-5 h-5" />
            <div className="min-w-0 flex-1">
              <div className="flex items-center h-5">
                <Bar className="h-3.5" w={textWidth(i, 25, 35)} />
              </div>
              <div className={"hidden items-center h-4 max-md:pointer-coarse:flex"}>
                <Bar className="h-3" w="6rem" />
              </div>
            </div>
          </div>
          <div className="hidden md:block">
            <Bar className="h-3" w="3.5rem" />
          </div>
          <div className="hidden sm:flex justify-end">
            <Bar className="h-3" w="2.5rem" />
          </div>
          <div className="flex items-center justify-end gap-0.5 w-[4.75rem]">
            <MoreButton />
          </div>
        </div>
      ))}
    </div>
  );
}

/** The grid view (FileGridView): folder tiles, then file tiles with their previews. */
function FileGridSkeleton({ className }: { className?: string }) {
  return (
    <div aria-hidden="true" data-testid="files-grid-skeleton" className={cn("p-4 space-y-5", className)}>
      <div>
        <div className="flex items-center h-4 mb-2 px-0.5">
          <Bar className="h-2.5" w="3.5rem" />
        </div>
        <div className="grid grid-cols-[repeat(auto-fill,minmax(11rem,1fr))] gap-2">
          {repeat(4, (i) => (
            <div className="xs-fileitem flex items-center gap-2.5 h-11 ps-3 pe-1" data-kind="folder">
              <Block className="xs-file-thumb w-5 h-5" />
              <span className="flex-1 min-w-0">
                <Bar className="h-3.5" w={textWidth(i, 40, 40)} />
              </span>
              <MoreButton className="opacity-0" />
            </div>
          ))}
        </div>
      </div>
      <div>
        <div className="flex items-center h-4 mb-2 px-0.5">
          <Bar className="h-2.5" w="2.5rem" />
        </div>
        <div className="grid grid-cols-[repeat(auto-fill,minmax(9.5rem,1fr))] gap-3">
          {repeat(8, (i) => (
            <div className="xs-fileitem flex flex-col overflow-hidden" data-kind="tile">
              <div className="xs-fileitem-thumb aspect-[4/3] flex items-center justify-center">
                <Block className="w-14 h-14" />
              </div>
              <div className="flex items-center gap-1 ps-2.5 pe-1 py-1.5 min-w-0">
                <div className="min-w-0 flex-1">
                  <div className="flex items-center h-5">
                    <Bar className="h-3.5" w={textWidth(i, 45, 40)} />
                  </div>
                  <div className="flex items-center h-4">
                    <Bar className="h-3" w="60%" />
                  </div>
                </div>
                <MoreButton className="opacity-0 max-md:pointer-coarse:opacity-100" />
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

/**
 * The listing while the first folder listing loads, in the view the user
 * picked. Shared by the page skeleton and FileBrowser's own loading state.
 * Without `view` (the server HTML) the boot script's data-boot-files-view
 * picks it.
 */
export function FilesListingSkeleton({ view }: { view?: "list" | "grid" }) {
  if (view === "grid") return <FileGridSkeleton />;
  if (view === "list") return <FileListSkeleton />;
  return (
    <>
      <FileListSkeleton className="boot-files-grid:hidden" />
      <FileGridSkeleton className="hidden boot-files-grid:block" />
    </>
  );
}

/**
 * The folder sidebar (files-sidebar.tsx) before its folders are listed: My
 * files (current on arrival) and Trash, as the library's SidebarNavRow rows.
 */
function FilesSidebarSkeleton() {
  return (
    <div data-surface="surface2" className="xs-pane flex flex-col h-full">
      <div className="px-3 h-14 box-content border-b flex items-center justify-between flex-shrink-0">
        <Bar className="h-3.5" w="3rem" />
        <span className="grid place-items-center w-8 h-8 shrink-0">
          <Plus className="xs-ic" data-size="sm" />
        </span>
      </div>
      <div className="xs-sidenav flex-1 overflow-hidden">
        <div className="xs-sidenav-row" data-current="" style={SIDEBAR_ROW}>
          <span className="xs-sidenav-twisty-gap" />
          <span className="xs-sidenav-main self-stretch" aria-current="page">
            <span className="xs-sidenav-glyph"><HardDrive className="xs-ic" /></span>
            <span className="flex items-center h-5">
              <Bar className="h-3" w="4rem" />
            </span>
          </span>
        </div>
        <div className="mt-3">
          <div className="xs-sidenav-row" style={SIDEBAR_ROW}>
            <span className="xs-sidenav-twisty-gap" />
            <span className="xs-sidenav-main self-stretch">
              <span className="xs-sidenav-glyph"><Trash2 className="xs-ic" /></span>
              <span className="flex items-center h-5">
                <Bar className="h-3" w="2.5rem" />
              </span>
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}

/** The list/grid switch (SegmentedControl size sm, icons only) with `on` checked. */
function ViewSwitchSkeleton({ on }: { on: "list" | "grid" }) {
  return (
    <span className="xs-seg" data-size="sm">
      <span role="radio" aria-checked={on === "list"} className="xs-seg-item" data-icon-only="">
        <LayoutList className="xs-ic" />
      </span>
      <span role="radio" aria-checked={on === "grid"} className="xs-seg-item" data-icon-only="">
        <LayoutGrid className="xs-ic" />
      </span>
    </span>
  );
}

/**
 * FilesHeader (files-header.tsx): the drawer button on narrow panes, the
 * breadcrumb, then search (an icon on a phone), sort, the list/grid switch,
 * refresh (not on a phone), the details toggle and the phone actions. The
 * Pro account picker shows the breadcrumb alone. The boot script's
 * data-boot-files-view and data-boot-files-details pick the switch's checked
 * view and whether the details toggle is on.
 */
function FilesHeaderSkeleton({ picker }: { picker: boolean }) {
  return (
    <div data-window-row-right="" className="xs-list-bar flex items-center gap-1 px-3 h-14 box-content min-w-0 flex-shrink-0">
      {picker ? null : <ToolIcon icon={Menu} className="lg:hidden" />}
      <div className="flex-1 min-w-0 flex items-center">
        <span className="flex items-center px-1.5 py-1 h-7">
          <Bar className="h-3.5" w="4rem" />
        </span>
      </div>
      {picker ? null : (
        <div className="flex items-center gap-1 shrink-0">
          <ToolIcon icon={Search} className="md:hidden" />
          <SearchFieldSkeleton className="hidden md:flex w-56" />
          <ToolIcon icon={ArrowUpDown} />
          <span className="flex shrink-0 boot-files-grid:hidden">
            <ViewSwitchSkeleton on="list" />
          </span>
          <span className="hidden shrink-0 boot-files-grid:flex">
            <ViewSwitchSkeleton on="grid" />
          </span>
          <ToolIcon icon={RefreshCw} className="hidden md:grid" />
          <span className="flex shrink-0 boot-files-details:hidden">
            <ToolIcon icon={PanelRight} />
          </span>
          <span className="hidden shrink-0 boot-files-details:flex">
            <span className="xs-icon-btn xs-tbar-btn xs-tbar-on" data-size="sm">
              <PanelRight className="xs-ic" />
            </span>
          </span>
          <PhoneActionsSkeleton className="flex desk:hidden" />
        </div>
      )}
    </div>
  );
}

/** FileDetailsPanel's body with nothing selected: the open folder's summary. */
function FileDetailsBodySkeleton() {
  return (
    <>
      <div className="xs-list-bar flex items-center justify-between px-4 h-11 flex-shrink-0">
        <Bar className="h-3.5" w="3.5rem" />
        <span className="grid place-items-center h-7 w-7 -me-1.5">
          <X className="xs-ic" data-size="sm" data-tone="muted" />
        </span>
      </div>
      <div className="flex-1 overflow-hidden">
        <div className="p-4 space-y-5">
          <div data-surface="surface2" data-raised="card" className="xs-pane aspect-[4/3] flex items-center justify-center">
            <FolderOpen className="w-14 h-14 xs-text" data-tone="primary" />
          </div>
          <div>
            <div className="flex items-center h-6">
              <Bar className="h-4" w="6rem" />
            </div>
            <div className="flex items-center h-5">
              <Bar className="h-3" w="8rem" />
            </div>
          </div>
          <div className="space-y-3">
            {repeat(2, (i) => (
              <div>
                <div className="flex items-center h-4">
                  <Bar className="h-2.5" w="2.5rem" />
                </div>
                <div className="flex items-center h-5">
                  <Bar className="h-3" w={i === 0 ? "3rem" : "1rem"} />
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </>
  );
}

/**
 * FileDetailsPanel when the boot script says it was left open: beside the
 * listing from lg, over it (raised) below lg.
 */
function FileDetailsSkeleton() {
  return (
    <>
      <div aria-hidden="true" className="hidden lg:boot-files-details:flex flex-shrink-0 w-72">
        <div data-edge="start" className="xs-pane flex flex-col flex-1 min-w-0">
          <FileDetailsBodySkeleton />
        </div>
      </div>
      <div aria-hidden="true" className="hidden max-lg:boot-files-details:flex absolute inset-y-0 end-0 z-30 w-80 max-w-[85%]">
        <div data-edge="start" data-raised="" className="xs-pane flex flex-col flex-1 min-w-0">
          <FileDetailsBodySkeleton />
        </div>
      </div>
    </>
  );
}

/** The Pro account picker (FileBrowser accountPickerMode): a heading and account cards. */
function AccountPickerSkeleton() {
  return (
    <div aria-hidden="true" className="p-4">
      <div className="flex items-center h-4 mb-2 px-0.5">
        <Bar className="h-2.5" w="7rem" />
      </div>
      <div className="grid gap-3 grid-cols-[repeat(auto-fill,minmax(14rem,1fr))]">
        {repeat(2, (i) => (
          <div className="xs-tile-btn flex items-center gap-3 p-3 min-w-0">
            <Circle className="w-10 h-10" />
            <div className="min-w-0 flex-1">
              <div className="flex items-center h-5">
                <Bar className="h-3.5" w={textWidth(i, 50, 30)} />
              </div>
              <div className="flex items-center h-4">
                <Bar className="h-3" w="75%" />
              </div>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

/**
 * The files page's own content: everything in the row next to the rail.
 * `embedded` is the variant drawn inside a Pro pane (useIsEmbedded()), which
 * has no rail, no Mountain View shell and fills its pane (h-full); there the
 * page opens on the account picker, without a sidebar or tools.
 *
 * Desktop: sidebar, header, listing and, when left open, the details panel.
 * Below 64rem the sidebar is a closed drawer, the header gets its Menu button,
 * the details panel lies over the listing and a create button floats.
 */
export function FilesSkeletonBody({ embedded = false }: { embedded?: boolean }) {
  return (
    <div aria-hidden="true" className={cn("flex flex-col flex-1 min-w-0", embedded && "h-full")} data-embedded={embedded ? "" : undefined}>
      <div className="relative flex flex-1 min-h-0 overflow-hidden">
        {embedded ? null : (
          <div data-surface="none" data-edge="end" className="xs-pane hidden lg:block flex-shrink-0 w-[var(--boot-files-sidebar-w,256px)]">
            <FilesSidebarSkeleton />
          </div>
        )}
        <div className="flex flex-col flex-1 min-w-0">
          <FilesHeaderSkeleton picker={embedded} />
          <div className="relative flex flex-1 min-h-0">
            <div className="relative flex-1 min-w-0 overflow-hidden">
              {embedded ? <AccountPickerSkeleton /> : <FilesListingSkeleton />}
            </div>
            {embedded ? null : (
              <>
                <div className="hidden max-lg:boot-files-details:block">
                  <div className="xs-scrim absolute inset-0 z-20" />
                </div>
                <FileDetailsSkeleton />
                {/* FileBrowser's create button below lg (Fab md), under the details panel. */}
                <div className="lg:hidden absolute bottom-0 end-0 z-20">
                  <span className="xs-btn xs-fab" data-variant="primary" data-size="md" data-folded="">
                    <Plus className="xs-ic" />
                  </span>
                </div>
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

/** Skeleton of the files page. */
export function FilesSkeleton({ label, labels }: FilesSkeletonProps) {
  return (
    <AppShellSkeleton
      surface="files"
      label={label}
      labels={labels}
      active="files"
      rowClassName={MV_CARD_ROW}
    >
      <FilesSkeletonBody />
    </AppShellSkeleton>
  );
}
