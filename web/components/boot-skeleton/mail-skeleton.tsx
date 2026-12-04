/**
 * The mail page as a skeleton: folder sidebar, message list and reading pane,
 * in each layout the app has (split, horizontal, focus, Mountain View, the
 * compact desktop, phone). Class lists follow the real components (components/mail/mail-app.tsx,
 * components/layout/sidebar.tsx, components/layout/mobile-header.tsx,
 * components/email/thread-list-item.tsx, components/email/email-viewer.tsx),
 * so the page fills in over it without anything moving.
 *
 * The pieces with a `density`/`shape` prop are shared with the loaded app's
 * own loading states (the list's skeleton rows, the sidebar before the
 * folders arrive, the viewer while a message loads). Without those props they
 * pick their variant by CSS from the boot attributes, which is what the page
 * skeleton needs; with them they draw exactly the one the app asks for.
 */
import type { ReactNode } from "react";
import {
  ArrowLeft,
  CalendarEvent,
  ChevronLeft,
  ChevronRight,
  Forward,
  Reply,
  ReplyAll,
  ChevronDown,
  ChevronsLeft,
  ChevronsRight,
  Filter,
  Mail,
  Menu,
  MoreVertical,
  Pencil,
  RefreshCw,
  Search,
  Settings,
  Square,
  Users,
} from "@/components/icons";
import { cn } from "@/lib/cn";
import { Skeleton } from "@/components/ui/skeleton";
import { Text, type TextSize, type TextWeight } from "@/components/ui/text";
import { ServerMarkup } from "./server-markup";
import { densityShowsAvatar, type Density } from "@/lib/density";
import { SkeletonRegion, repeat, textWidth } from "./kit";
import { AppShellSkeleton, type RailLabels } from "./shell";

export interface MailSkeletonProps {
  /** common.loading */
  label?: string;
  /** Rail labels for the phone bottom bar (sidebar.*). */
  labels?: RailLabels;
}

/** Folder row indent: the row's own start padding and the expand chevron's slot (sidebar.tsx). */
export const FOLDER_ROW_PX_BASE = 8;
export const FOLDER_CHEVRON_SLOT = 20;

/**
 * One line of placeholder text that is exactly as tall as a line of the real
 * text (h-lh: one line-height of the library text role it stands for), with
 * the library skeleton bar centred on it. `bar` is the bar's height in px.
 */
function TextLine({
  className,
  w,
  bar = 12,
  size,
  weight,
}: {
  className?: string;
  w: string;
  bar?: number;
  size?: TextSize;
  weight?: TextWeight;
}) {
  return (
    <Text aria-hidden="true" size={size} weight={weight} className={cn("relative block h-lh", className)}>
      <Skeleton className="absolute inset-y-0 start-0 my-auto" style={{ width: w, height: bar }} />
    </Text>
  );
}

/** A library skeleton shape of a fixed size: a box (button, field), or a circle (avatar). */
function Box({ w, h, round = false, className }: { w: number | string; h: number | string; round?: boolean; className?: string }) {
  return <Skeleton shape={round ? "avatar" : "block"} className={className} style={{ width: w, height: h }} />;
}

// --- Sidebar -----------------------------------------------------------------

/**
 * Folder rows as SidebarRow draws them (sidebar.tsx): text-sm, the density's
 * block padding, a 2px leading stripe, the chevron slot and a 16px icon.
 * Under Mountain View the rows are 32px pills with 20px icons, as
 * globals.css makes the real ones.
 */
export function FolderRowsSkeleton({ count = 7 }: { count?: number }) {
  return (
    <div aria-hidden="true">
      {repeat(count, (i) => (
        <Text
          as="div"
          size="sm"
          className={cn(
            "w-full flex items-center tap:min-h-[44px] pe-2 border-s-2 border-transparent",
            "mv:min-h-[var(--mv-nav-row-h)] mv:me-3 mv:pe-4 mv:border-s-0",
          )}
          style={{ paddingBlock: "var(--density-sidebar-py)" }}
        >
          <span className="flex-shrink-0 desk:max-lg:hidden" style={{ width: FOLDER_ROW_PX_BASE + FOLDER_CHEVRON_SLOT }} />
          <span className="flex items-center gap-2 mv:gap-[18px] min-w-0 flex-1 desk:max-lg:justify-center">
            <span className="flex items-center justify-center flex-shrink-0 w-4 h-4 mv:w-5 mv:h-5">
              <Box w="100%" h="100%" />
            </span>
            <TextLine className="flex-1 desk:max-lg:hidden" w={textWidth(i, 35, 30)} />
          </span>
        </Text>
      ))}
    </div>
  );
}

/** The "Folders" section header (SidebarSectionHeader, first). */
function FolderSectionHeaderSkeleton({ className }: { className?: string }) {
  return (
    <div aria-hidden="true" className={cn("w-full flex items-center pb-1 px-3 pt-3", className)}>
      <span className="flex flex-1 min-w-0 items-center">
        <ChevronDown className="xs-ic" data-size="xs" data-tone="muted" />
        <TextLine className="ms-1.5 w-16" size="sm" weight="semibold" w="100%" />
      </span>
      <span className="-my-0.5 h-6 w-6 grid place-items-center">
        <Settings className="xs-ic" data-size="xs" data-tone="muted" />
      </span>
    </div>
  );
}

function SidebarSkeleton({ embedded }: { embedded: boolean }) {
  return (
    // The folder pane (the mock's .side): the library's second surface and its rule.
    <div data-surface="surface2" className="xs-mailapp-pane relative flex flex-col h-full border-e overflow-hidden">
      {/* Header: collapse button and account switcher. Hidden in a Pro pane and under Mountain View. */}
      {!embedded && (
        <div data-surface="none" className="xs-mailapp-pane border-b desk:mv:hidden">
          <div className="flex items-center h-14 gap-1 px-2 desk:max-lg:justify-center">
            <span className="hidden desk:flex items-center justify-center h-8 w-8 flex-shrink-0">
              <ChevronsLeft className="xs-ic desk:max-lg:hidden" data-size="sm" data-tone="muted" />
              {/* A compact desktop folds the sidebar to its icons (sidebarFolded). */}
              <ChevronsRight className="xs-ic hidden desk:max-lg:block" data-size="sm" data-tone="muted" />
            </span>
            <span className="flex flex-1 min-w-0 items-center gap-2 px-2 py-1.5 desk:max-lg:hidden desk:boot-sidebar-compose:hidden">
              <Box w={36} h={36} round />
              <span className="min-w-0 flex-1">
                <TextLine size="sm" w="70%" />
                <TextLine size="xs" w="85%" bar={10} />
              </span>
              <ChevronDown className="xs-ic" data-size="xs" data-tone="muted" />
            </span>
            {/* Compose in place of the account switcher (sidebarAccountSwitcher off). */}
            <span className="hidden desk:boot-sidebar-compose:block desk:max-lg:hidden flex-1 min-w-0">
              <Box w="100%" h={36} />
            </span>
          </div>
          {/* With Compose set to the sidebar: under the account switcher, and
              the folded sidebar's own button. */}
          <div className="hidden boot-compose-sidebar:contents">
            <div className="hidden desk:block desk:max-lg:hidden desk:boot-sidebar-compose:hidden px-2 pb-2">
              <Box w="100%" h={36} />
            </div>
            <div className="hidden desk:max-lg:flex justify-center pb-2">
              <Box w={40} h={40} />
            </div>
          </div>
        </div>
      )}
      {/* Mountain View: the Compose button heads the navigation. */}
      {!embedded && (
        <div className="hidden desk:mv:block pt-2 pb-3 px-3">
          <span className="relative flex w-fit items-center gap-3 ps-4 pe-6 h-[var(--mv-compose-h,56px)]">
            {/* The Compose button's place: a library skeleton box behind its glyph. */}
            <Box w="100%" h="100%" className="absolute inset-0" />
            <Pencil className="xs-ic relative" data-size="lg" data-tone="muted" />
            <span className="relative w-14 desk:max-lg:hidden" />
          </span>
        </div>
      )}
      <div className="flex-1 overflow-hidden">
        {/* Mountain View lists the folders without a heading. */}
        <FolderSectionHeaderSkeleton className={cn("desk:max-lg:hidden", !embedded && "desk:mv:hidden")} />
        <FolderRowsSkeleton />
      </div>
    </div>
  );
}

// --- Message list ------------------------------------------------------------

/** How the list draws its rows (useListRowShape, plus Mountain View's own rows). */
export type MailRowShape = "stacked" | "one-line" | "mv";

interface RowOptions {
  /** Live: the density setting. Left out, the boot attributes decide by CSS. */
  density?: Density;
  /** Live: whether rows show a preview (showPreview). */
  preview?: boolean;
}

/** Classes for the avatar, or null where the density has none. */
function avatarClass(o: RowOptions): string | null {
  if (o.density === undefined) return "boot-no-avatar:hidden";
  return densityShowsAvatar(o.density) ? "" : null;
}

/** Classes for the two preview lines, or null where the row has none. */
function previewClass(o: RowOptions): string | null {
  if (o.density === undefined) return "boot-dense:hidden boot-no-preview:hidden";
  return o.preview === false || o.density === "compact" || o.density === "extra-compact" ? null : "";
}

/** Classes for the preview's second line, which only comfortable rows have (mail-15). */
function secondPreviewLineClass(o: RowOptions): string | null {
  if (o.density === undefined) return "boot-one-preview-line:hidden";
  return o.density === "comfortable" ? "" : null;
}

/*
 * The rows below are drawn dozens of times, so they use the short classes in
 * app/boot-skeleton.css (mail section) for what every row repeats: sk-mrow
 * (the row and its rule), sk-mcell (the cell: the density's padding and gap,
 * and its minimum height), sk-mav (the avatar's column) and sk-ml (a line of
 * text, with its bar).
 */

/** One line of row text, as tall as the real line; `w` is the bar's width. */
function L({ className, w, size = "sm" }: { className?: string; w: string; size?: TextSize }) {
  return (
    <Text size={size} className={cn("sk-ml", className)}>
      <Skeleton className="absolute inset-y-0 start-0 my-auto" style={{ width: w }} />
    </Text>
  );
}

/** A stacked row (ThreadListItem on phones and in the split list). */
function StackedRow({ i, o }: { i: number; o: RowOptions }) {
  const avatar = avatarClass(o);
  const preview = previewClass(o);
  const secondLine = secondPreviewLineClass(o);
  return (
    <div className="sk-mrow max-desk:mv:border-b-transparent">
      <div className="sk-mcell sk-mcell-min">
        {avatar !== null && (
          <span className={cn("sk-mav", avatar)}>
            <Skeleton shape="avatar" className="w-10 h-10" style={{ width: 40, height: 40 }} />
          </span>
        )}
        <span className="block flex-1 min-w-0">
          <span className="flex items-center justify-between gap-2 mb-1">
            <L className="flex-1" w={textWidth(i, 30, 30)} />
            <L className="w-10" size="xs" w="100%" />
          </span>
          <L className="mb-1" w={textWidth(i + 3, 55, 35)} />
          {preview !== null && (
            <span className={cn("block", preview)}>
              {/* Mountain View's phone rows keep the preview to one line, beside a 32px star. */}
              <L className="leading-relaxed max-desk:mv:h-8" w="95%" />
              {secondLine !== null && (
                <L className={cn("leading-relaxed max-desk:mv:hidden", secondLine)} w={textWidth(i + 5, 45, 40)} />
              )}
            </span>
          )}
        </span>
      </div>
    </div>
  );
}

/** A one-line row (the focused list and the bottom reading pane on a desktop). */
function OneLineRow({ i, o }: { i: number; o: RowOptions }) {
  const avatar = avatarClass(o);
  return (
    <div className="sk-mrow">
      <div className="sk-mcell items-center">
        {avatar !== null && (
          <span className={cn("sk-mav", avatar)}>
            <Skeleton shape="avatar" />
          </span>
        )}
        <span className="flex flex-1 min-w-0 gap-3">
          <L className="w-32 lg:w-40" w={textWidth(i, 50, 40)} />
          <L className="flex-1" w={textWidth(i + 2, 35, 45)} />
          <L className="w-10 self-center" size="xs" w="100%" />
        </span>
      </div>
    </div>
  );
}

/** Mountain View's row on a tablet or desktop: check box and star, then one 40px line. */
function MvRow({ i }: { i: number }) {
  return (
    <div className="sk-mrow">
      <div className="sk-mcell items-center py-0 min-h-10">
        {/* The check box and the star, 26px each (an 18px icon in p-1). */}
        <span className="flex flex-shrink-0 items-center gap-[2px]">
          <span className="grid place-items-center w-[26px] h-[26px]">
            <span className="xs-checkbox" />
          </span>
          <span className="grid place-items-center w-[26px] h-[26px]">
            <Box w={14} h={14} round />
          </span>
        </span>
        <span className="flex flex-1 min-w-0 gap-3">
          <L className="w-32 lg:w-40" w={textWidth(i, 45, 40)} />
          <L className="flex-1" w={textWidth(i + 2, 35, 45)} />
          <L className="w-10 self-center" size="xs" w="100%" />
        </span>
      </div>
    </div>
  );
}

/** Enough rows of each shape to fill a tall viewport. */
const ROWS: Record<MailRowShape, number> = { stacked: 16, "one-line": 32, mv: 22 };

/**
 * Message list rows. With `shape`, the rows the loaded list is about to draw
 * (EmailList's loading state); without, every shape, shown by CSS from the
 * boot attributes (one-line where useListRowShape says so, Mountain View's
 * rows from a tablet up).
 */
export function MailListRowsSkeleton({
  shape,
  density,
  preview,
  className,
}: { shape?: MailRowShape; className?: string } & RowOptions) {
  const o: RowOptions = { density, preview };
  if (shape) {
    return (
      <div aria-hidden="true" className={className} data-mail-row-skeleton={shape}>
        {repeat(ROWS[shape], (i) =>
          shape === "stacked" ? <StackedRow i={i} o={o} /> : shape === "one-line" ? <OneLineRow i={i} o={o} /> : <MvRow i={i} />,
        )}
      </div>
    );
  }
  return (
    <div aria-hidden="true" className={className}>
      <div className="desk:boot-focus:hidden desk:boot-horizontal:hidden desk:mv:hidden">
        {repeat(ROWS.stacked, (i) => <StackedRow i={i} o={o} />)}
      </div>
      <div className="hidden desk:boot-std:boot-focus:block desk:boot-std:boot-horizontal:block">
        {repeat(ROWS["one-line"], (i) => <OneLineRow i={i} o={o} />)}
      </div>
      <div className="hidden desk:mv:block">{repeat(ROWS.mv, (i) => <MvRow i={i} />)}</div>
    </div>
  );
}

/** The list header row: select toggle, search field, folder menu (mail-app.tsx). */
function ListToolbarSkeleton({ embedded }: { embedded: boolean }) {
  const icon = "flex items-center justify-center h-8 w-8 shrink-0";
  const round = "grid place-items-center w-10 h-10 shrink-0";
  return (
    <div className="xs-mailapp-pane border-b max-desk:hidden">
      <div className={cn("px-3 h-14 flex items-center", !embedded && "desk:mv:hidden")}>
        <div className="flex items-center gap-1 w-full">
          <span className={icon}>
            <Square className="xs-ic" data-size="sm" data-tone="muted" />
          </span>
          {/* The library search field (SearchField, .xs-search), drawn as plain markup. */}
          <span className="xs-search flex-1" data-size="sm">
            <Search className="xs-ic" aria-hidden="true" />
            <span className="xs-input flex items-center w-full h-8 pe-16">
              <TextLine className="flex-1" size="sm" w="6rem" />
            </span>
            <span className="absolute end-1 top-1/2 -translate-y-1/2 flex items-center gap-0.5">
              <span className="pointer-coarse:hidden">
                <kbd className="xs-kbd">/</kbd>
              </span>
              <span className="p-1">
                <Filter className="xs-ic" data-size="sm" data-tone="muted" />
              </span>
            </span>
          </span>
          <span className={icon}>
            <MoreVertical className="xs-ic" data-size="sm" data-tone="muted" />
          </span>
        </div>
      </div>
      {/* Mountain View's list toolbar (MvListToolbar). */}
      {!embedded && (
        <div className="hidden desk:mv:flex items-center gap-1 h-12 ps-[5px] pe-2 shrink-0">
          <span className={round}>
            <Square className="xs-ic" data-tone="muted" />
          </span>
          <span className={round}>
            <RefreshCw className="xs-ic" data-tone="muted" />
          </span>
          <span className={round}>
            <MoreVertical className="xs-ic" data-tone="muted" />
          </span>
          <span className="flex-1 min-w-0" />
          <TextLine className="w-24 pe-2 shrink-0" size="xs" w="100%" />
        </div>
      )}
    </div>
  );
}

/**
 * The phone and tablet header (MobileHeader): menu, the search pill on
 * phones or the folder name on tablets, the ⋮ menu and the account.
 */
function MobileHeaderSkeleton() {
  return (
    <div
      className={cn(
        "xs-mailapp-pane desk:hidden flex items-center justify-between h-14 shrink-0",
        "border-b px-4",
        "mv:mx-2 mv:mt-2 mv:mb-1 mv:border-b-0 mv:px-2",
      )}
    >
      <span className="flex items-center gap-2 min-w-0 flex-shrink-0">
        <span className="flex items-center justify-center h-11 w-11">
          <Menu className="xs-ic" data-size="lg" />
        </span>
        <TextLine className="max-desk:hidden w-28" size="lg" weight="semibold" w="100%" bar={16} />
      </span>
      {/* The phone's search pill: the library search field, drawn as plain markup. */}
      <span className="xs-search desk:hidden flex-1 min-w-0 mx-1 mv:mx-0">
        <Search className="xs-ic" data-size="sm" aria-hidden="true" />
        <span className="xs-input flex items-center w-full h-10">
          <TextLine className="flex-1" size="sm" w="7rem" />
        </span>
      </span>
      <span className="flex items-center gap-1 flex-shrink-0">
        <span className="flex items-center justify-center h-11 w-11">
          <MoreVertical className="xs-ic" data-size="lg" />
        </span>
        <span className="flex items-center justify-center w-10 h-10 pointer-coarse:w-11 pointer-coarse:h-11">
          <Skeleton shape="avatar" />
        </span>
      </span>
    </div>
  );
}

// --- Reading pane --------------------------------------------------------------

/**
 * The viewer while a message loads (EmailViewer's loading state draws this
 * same component): the toolbar, the subject block and the sender block of the
 * default reader, then the message body's tinted sheet.
 */
/**
 * The reader's top toolbar while a message loads. The loaded reader lifts its
 * toolbar above the message row on a tablet or desktop (EmailViewer's
 * `liftToolbar`); its loading state draws this there too, so the row below
 * doesn't move when the message arrives. `end` is a real control at the end
 * of the row (the reader's plugin panel button), where the loaded toolbar has it.
 */
export function MailMessageToolbarSkeleton({ end }: { end?: ReactNode } = {}) {
  const button = <Box w={80} h={32} />;
  return (
    <div className="xs-mailapp-pane flex-shrink-0 border-b">
      <div data-window-row-right="" className="px-2 sm:px-4 lg:px-6 flex items-center h-14">
        {/* Phones: back, then icon-over-label actions. */}
        <div className="sm:hidden flex items-center justify-between gap-0.5 w-full">
          <span className="flex items-center justify-center h-9 w-9 -ms-1 flex-shrink-0">
            <ArrowLeft className="xs-ic" data-size="lg" data-flip-rtl="" />
          </span>
          {repeat(6, (i) => (
            <span className="flex flex-col items-center gap-1 px-1 flex-1">
              <Box w={20} h={20} />
              <Skeleton style={{ width: i === 5 ? "3.5rem" : "2.25rem", height: 8 }} />
            </span>
          ))}
        </div>
        <div className="max-sm:hidden flex items-center justify-between gap-2 w-full">
          <div className="flex items-center gap-2">
            {/* Back to the list, where the reader has the list's place (focus, or a window too narrow for two panes). */}
            <span className="hidden desk:boot-onepane:flex items-center justify-center h-9 w-9 -ms-1 flex-shrink-0">
              <ArrowLeft className="xs-ic" data-size="lg" data-flip-rtl="" />
            </span>
            {button}
            {button}
            {button}
          </div>
          <div className="flex items-center gap-2">
            {button}
            {button}
            <span className="max-desk:hidden">{button}</span>
            <Box w={32} h={32} />
            {end}
          </div>
        </div>
      </div>
    </div>
  );
}

export function MailMessageSkeleton({ className, toolbar = true }: { className?: string; toolbar?: boolean }) {
  return (
    <div aria-hidden="true" className={cn("xs-mailapp-pane flex-1 min-w-0 flex flex-col h-full overflow-hidden", className)}>
      {toolbar ? <MailMessageToolbarSkeleton /> : null}
      <div className="xs-mailapp-pane border-b">
        <div className="px-4 lg:px-6" style={{ paddingBlock: "var(--density-header-py)" }}>
          <div className="flex items-start justify-between gap-2 lg:gap-4">
            <TextLine className="flex-1 min-w-0" size="lg" weight="bold" w="70%" bar={18} />
            {/* Date and size. */}
            <span className="w-28 max-sm:hidden flex flex-col items-end">
              <TextLine className="w-full" size="sm" w="100%" />
              <TextLine className="w-8" size="xs" w="100%" bar={10} />
            </span>
          </div>
        </div>
      </div>
      <div className="xs-mailapp-pane px-4 lg:px-6 border-b" style={{ paddingBlock: "var(--density-header-py)" }}>
        <div className="flex items-start" style={{ gap: "var(--density-item-gap)" }}>
          <Box w={40} h={40} round />
          <div className="flex-1 min-w-0">
            <TextLine weight="semibold" w="10rem" />
            <TextLine className="leading-6" size="sm" w="13rem" />
            <TextLine className="leading-6" size="sm" w="16rem" />
          </div>
        </div>
      </div>
      <div data-surface="surface2" className="xs-mailapp-pane flex-1 overflow-hidden">
        <div className="px-6 pt-4 pb-6">
          <div className="space-y-3">
            {["100%", "83%", "67%", "100%", "75%"].map((w, i) => (
              <Skeleton key={i} style={{ width: w, height: 16 }} />
            ))}
          </div>
        </div>
      </div>
      {/* Phones: the reply bar along the bottom (previous, reply, reply all, forward, next). */}
      <div className="xs-mailapp-pane sm:hidden flex items-center flex-shrink-0 border-t pb-[calc(env(safe-area-inset-bottom)/2)]">
        {[ChevronLeft, Reply, ReplyAll, Forward, ChevronRight].map((Icon, i) => (
          <span key={i} className="flex flex-col items-center justify-center gap-1 py-2 px-1 min-h-[44px] grow shrink-0 basis-[64px]">
            <Icon className="xs-ic" data-size="lg" data-tone="muted" />
            <Skeleton className="my-px" style={{ width: "2.25rem", height: 8 }} />
          </span>
        ))}
      </div>
    </div>
  );
}

/**
 * A conversation on a phone while it loads (ThreadConversationView): the
 * header with back, subject and count, then the message cards.
 */
export function MailConversationSkeleton({ className }: { className?: string }) {
  return (
    <div aria-hidden="true" className={cn("xs-mailapp-pane flex-1 min-w-0 flex flex-col h-full overflow-hidden", className)}>
      <div
        className="xs-mailapp-pane flex items-center px-4 border-b"
        style={{ gap: "var(--density-item-gap)", paddingBlock: "var(--density-header-py)" }}
      >
        <span className="flex items-center justify-center h-11 w-11 -ms-2 flex-shrink-0">
          <ArrowLeft className="xs-ic" data-size="lg" data-flip-rtl="" />
        </span>
        <span className="flex-1 min-w-0">
          <TextLine weight="semibold" w="80%" />
          <TextLine weight="semibold" w="45%" />
          <TextLine size="sm" w="5rem" />
        </span>
        <span className="flex items-center gap-1 flex-shrink-0">
          {repeat(4, () => <Box w={44} h={44} />)}
        </span>
      </div>
      <div className="flex-1 overflow-hidden">
        <div className="space-y-3" style={{ padding: "var(--density-card-p)" }}>
          {repeat(3, (i) => (
            <div className="xs-card overflow-hidden">
              <div className="w-full flex items-start" style={{ gap: "var(--density-item-gap)", padding: "var(--density-card-p)" }}>
                <Box w={40} h={40} round />
                <span className="flex-1 min-w-0">
                  <TextLine className="mb-0.5" w={textWidth(i, 35, 25)} />
                  <TextLine size="sm" w="3rem" />
                </span>
              </div>
              <div data-surface="none" className="xs-mailapp-pane border-t px-4 py-4 space-y-3">
                {["100%", "83%", textWidth(i + 2, 40, 40)].map((w, j) => (
                  <Skeleton key={j} style={{ width: w, height: 14 }} />
                ))}
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

/** The empty reading pane: nothing open (EmailViewer without an email). */
function EmptyReaderSkeleton({ className }: { className?: string }) {
  return (
    <div
      aria-hidden="true"
      className={cn("xs-reader-empty flex-1 min-w-0 flex flex-col items-center justify-center", className)}
    >
      {/* The library's empty state (EmptyState, .xs-empty): its icon tile, then the title and line as skeletons. */}
      <div className="xs-empty-inner p-8">
        <div className="xs-empty-icon">
          <Mail />
        </div>
        <TextLine className="mb-2 w-56" size="lg" weight="semibold" w="100%" bar={16} />
        <TextLine className="w-72" w="100%" />
        <span className="mt-6">
          <Box w={112} h={40} />
        </span>
      </div>
    </div>
  );
}

/** The reader's frame (EmailViewer's shell()). */
function ReaderFrame({ children }: { children: ReactNode }) {
  return (
    <div className="xs-mailapp-pane flex-1 flex flex-col h-full overflow-hidden relative">
      <div className="flex-1 min-h-0 flex flex-row overflow-hidden relative">{children}</div>
    </div>
  );
}

/** Mountain View's side panel rail (MvSidePanel): calendar and contacts. */
function MvSidePanelSkeleton() {
  return (
    <div aria-hidden="true" className="hidden desk:mv:flex boot-no-mv-side:hidden w-14 shrink-0 flex-col items-center gap-2 pt-3">
      <span className="grid h-10 w-10 place-items-center boot-no-calendar:hidden">
        <CalendarEvent className="xs-ic" data-size="lg" data-tone="primary" />
      </span>
      <span className="grid h-10 w-10 place-items-center boot-no-contacts:hidden">
        <Users className="xs-ic" data-size="lg" data-tone="primary" />
      </span>
      <span className="my-1 w-5">
        <span className="xs-sep" data-orientation="horizontal" />
      </span>
    </div>
  );
}

// --- The page ------------------------------------------------------------------

/**
 * The mail page's own content: everything in the row next to the rail.
 * `embedded` is the variant drawn inside a Pro pane (useIsEmbedded()), which
 * has no rail, no Mountain View shell and fills its pane (h-full).
 */
export function MailSkeletonBody({ embedded = false }: { embedded?: boolean }) {
  return (
    <>
      {/* Folders: in the flow on a desktop (folded to icons on a compact one),
          a closed drawer on a phone. */}
      <div
        aria-hidden="true"
        className="flex-shrink-0 h-full max-desk:hidden max-lg:w-12! max-lg:mv:w-[72px]!"
        style={{ width: "var(--boot-mail-sidebar-w, 256px)" }}
      >
        <SidebarSkeleton embedded={embedded} />
      </div>
      {/* AppMain. Under Mountain View the rounded card inset from the canvas. */}
      <div
        className={cn(
          "flex flex-col flex-1 min-w-0 h-full",
          !embedded && "desk:mv:h-auto desk:mv:mb-4 desk:mv:me-4 desk:mv:overflow-hidden",
        )}
      >
        <div className={cn("relative flex flex-1 min-h-0", !embedded && "desk:boot-horizontal:flex-col")}>
          {/* The message list. */}
          <div
            className={cn(
              "xs-mailapp-pane relative flex flex-col min-w-0 h-full border-e",
              // Phones give an open message the whole width.
              "max-desk:flex-1 max-desk:border-e-0 max-desk:boot-open:hidden",
              "desk:flex-shrink-0 desk:w-[var(--boot-mail-list-w,384px)]",
              embedded && "desk:max-w-[max(220px,55%)]",
              // Focus (and split in a window too narrow for two panes): the
              // list takes the width while nothing is open and makes way for the reader.
              "desk:boot-onepane:w-auto desk:boot-onepane:flex-1 desk:boot-onepane:border-e-0 desk:boot-onepane:boot-open:hidden",
              // Horizontal (desktop only): the list on top, full width.
              !embedded && [
                "desk:boot-horizontal:w-full desk:boot-horizontal:h-auto desk:boot-horizontal:border-e-0",
                "desk:boot-horizontal:flex-1 desk:boot-horizontal:min-h-0",
                "desk:boot-horizontal:boot-open:flex-none desk:boot-horizontal:boot-open:h-[var(--boot-mail-list-h,320px)]",
                // The list over the reader: the rule between them.
                "desk:boot-horizontal:boot-open:border-b",
              ],
            )}
          >
            {!embedded && <MobileHeaderSkeleton />}
            <ListToolbarSkeleton embedded={embedded} />
            <div className="flex-1 min-h-0 flex flex-col">
              <div className={cn("flex-1 overflow-hidden relative pb-20", !embedded && "desk:pb-0")}>
                <MailListRowsSkeleton />
              </div>
            </div>
            {/* The round Compose button (Mountain View's sits in its navigation). */}
            <span
              className={cn(
                "absolute z-40 bottom-4 end-4 h-12 w-12 max-desk:h-14 max-desk:w-14",
                "max-desk:mv:w-36",
                // A desktop has it only with Compose set to float over the
                // list, and then with its label; a Pro pane keeps the round one.
                !embedded && "desk:hidden desk:boot-compose-floating:block desk:w-32",
              )}
            >
              <Box w="100%" h="100%" />
            </span>
          </div>
          {/* The reading pane. */}
          <div
            className={cn(
              "xs-mailapp-pane flex flex-col flex-1 min-w-0 h-full desk:relative",
              "max-desk:hidden max-desk:boot-open:flex",
              "desk:boot-onepane:hidden desk:boot-onepane:boot-open:flex",
              !embedded && "desk:boot-horizontal:hidden desk:boot-horizontal:boot-open:flex desk:boot-horizontal:h-auto desk:boot-horizontal:min-h-0",
            )}
          >
            <ReaderFrame>
              <EmptyReaderSkeleton className="boot-open:hidden" />
              {/* A conversation link opens the conversation view on a phone, its newest message elsewhere. */}
              <MailMessageSkeleton className="hidden boot-open:flex max-desk:boot-thread:hidden" />
              <MailConversationSkeleton className="hidden max-desk:boot-thread:flex" />
            </ReaderFrame>
          </div>
        </div>
      </div>
      {!embedded && <MvSidePanelSkeleton />}
    </>
  );
}

/**
 * Skeleton of the mail page. `embedded`: the mail app inside a Pro pane, which
 * draws only its body at the pane's height.
 */
export function MailSkeleton({ label, labels, embedded = false }: MailSkeletonProps & { embedded?: boolean }) {
  if (embedded) {
    return (
      <ServerMarkup>
        <SkeletonRegion surface="mail" label={label} className="xs-mailapp-pane flex h-full overflow-hidden">
          <MailSkeletonBody embedded />
        </SkeletonRegion>
      </ServerMarkup>
    );
  }
  return (
    <AppShellSkeleton
      surface="mail"
      label={label}
      labels={labels}
      active="mail"
      mvSearch
      bottomBarClassName="max-desk:boot-open:hidden"
    >
      <MailSkeletonBody />
    </AppShellSkeleton>
  );
}
