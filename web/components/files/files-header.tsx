"use client";

import { useMemo, useRef, useState, type ReactNode } from "react";
import { useTranslations } from "next-intl";
import {
  Menu, Search, X, ArrowUpDown, LayoutGrid, LayoutList,
  PanelRight, Download, Trash2, Scissors, Copy, Pencil, Share2, Clipboard,
  FolderOpen, Folder, ArrowUp, ArrowDown, RefreshCw, RotateCcw, FolderInput,
} from "@/components/icons";
import { Button } from "@/components/ui/button";
import { IconButton } from "@/components/ui/icon-button";
import { BreadcrumbButton, BreadcrumbMoreButton, BreadcrumbSeparator } from "@/components/ui/breadcrumb";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { Separator } from "@/components/ui/separator";
import { Spinner } from "@/components/ui/spinner";
import { Text } from "@/components/ui/text";
import { ToolbarButton, ToolbarSearch } from "@/components/ui/toolbar";
import { ContextMenu, ContextMenuItem, ContextMenuSeparator, ContextMenuCheckItem } from "@/components/ui/context-menu";
import { useContextMenu } from "@/hooks/use-context-menu";
import { useMediaQuery } from "@/hooks/use-media-query";
import { PhoneHeaderActions } from "@/components/layout/phone-header-actions";
import { cn } from "@/lib/utils";
import { isInternalDrag, readDraggedNames } from "@/components/files/file-item-parts";
import { PluginActions } from "@/components/plugins/plugin-actions";
import { useFileStore } from "@/stores/file-store";
import type { FileResourceView } from "@/lib/plugin-types";

export type SortKey = "name" | "size" | "modified";
export type SortDir = "asc" | "desc";
export type ViewMode = "list" | "grid";

export interface Crumb {
  /** Folder id; null for the root. */
  id: string | null;
  name: string;
  path: string;
}

interface SelectionActions {
  count: number;
  /** Files among the selection, for the download count. */
  fileCount: number;
  canOpen: boolean;
  canRename: boolean;
  canShare: boolean;
  onOpen: () => void;
  onDownload: () => void;
  onShare: () => void;
  onRename: () => void;
  /** Move to… a folder picked from the tree; undefined where items can't move. */
  onMoveTo?: () => void;
  onCut: () => void;
  onCopy: () => void;
  onDelete: () => void;
  onClear: () => void;
  /** The selection as plugins see it (file-actions). */
  pluginFiles: FileResourceView[];
  /** The one selected item's type, so plugins can offer type-specific actions; undefined for several. */
  pluginMimeType?: string;
  /** Items in the trash: Restore and Delete permanently, nothing else. */
  trash?: boolean;
  onRestore?: () => void;
}

interface FilesHeaderProps {
  crumbs: Crumb[];
  /** Pro shell: a label between the root and the account's folders. */
  accountLabel?: string | null;
  onNavigateCrumb: (crumb: Crumb) => void;
  onNavigateAccountRoot?: () => void;
  onDropOnCrumb: (names: string[], targetId: string | null) => void;
  onMenuClick?: () => void;
  menuOpen?: boolean;
  searchQuery: string;
  onSearchChange: (q: string) => void;
  searchInputRef: React.RefObject<HTMLInputElement | null>;
  sortKey: SortKey;
  sortDir: SortDir;
  onSortChange: (key: SortKey, dir: SortDir) => void;
  viewMode: ViewMode;
  onViewModeChange: (mode: ViewMode) => void;
  showDetails: boolean;
  onToggleDetails: () => void;
  clipboardCount: number;
  onPaste: () => void;
  onRefresh: () => void;
  isLoading: boolean;
  compact: boolean;
  /** Hide the tools that only apply to a folder listing (Pro account picker). */
  toolsHidden?: boolean;
  selection: SelectionActions | null;
  /** In the trash: the Empty trash button. */
  emptyTrash?: { onEmpty: () => void; disabled: boolean };
  /** The plugin side panel's button, after the details button (desktop and tablet). */
  panelToggle?: ReactNode;
}

const MAX_VISIBLE_CRUMBS = 3;

export function FilesHeader({
  crumbs,
  accountLabel,
  onNavigateCrumb,
  onNavigateAccountRoot,
  onDropOnCrumb,
  onMenuClick,
  menuOpen,
  searchQuery,
  onSearchChange,
  searchInputRef,
  sortKey,
  sortDir,
  onSortChange,
  viewMode,
  onViewModeChange,
  showDetails,
  onToggleDetails,
  clipboardCount,
  onPaste,
  onRefresh,
  isLoading,
  compact,
  toolsHidden,
  selection,
  emptyTrash,
  panelToggle,
}: FilesHeaderProps) {
  const t = useTranslations("files");
  const tMenu = useTranslations("menuAudit");
  const sortMenu = useContextMenu<null>();
  const overflowMenu = useContextMenu<Crumb[]>();
  const [searchOpen, setSearchOpen] = useState(false);
  const [dropCrumb, setDropCrumb] = useState<string | null>(null);
  // A phone's row has no room for the path next to every tool: sort, view and details go in the ⋮.
  const narrow = useMediaQuery("(max-width: 30rem)") && compact;
  const toolsRef = useRef<HTMLDivElement>(null);

  const headerClass = "flex items-center gap-1 px-3 h-14 box-content border-b min-w-0 flex-shrink-0";
  // The row is px-3; the margin puts the button where the reader has it (px-4, lg:px-6).
  const toggleSlot = panelToggle ? <div className="flex items-center shrink-0 me-1 lg:me-3" data-panel-toggle-slot="">{panelToggle}</div> : null;

  // Deep paths keep the root and the last folders; the rest go in a menu.
  // A phone only fits the folder you are in, with the way up in the menu.
  const onlyLast = narrow ? crumbs.length > 1 : compact && crumbs.length > 2;
  const hidden = onlyLast
    ? crumbs.slice(0, -1)
    : crumbs.length > MAX_VISIBLE_CRUMBS + 1 ? crumbs.slice(1, crumbs.length - MAX_VISIBLE_CRUMBS + 1) : [];
  const visible = onlyLast
    ? crumbs.slice(-1)
    : hidden.length > 0 ? [crumbs[0], ...crumbs.slice(crumbs.length - MAX_VISIBLE_CRUMBS + 1)] : crumbs;

  const crumbDropProps = (crumb: Crumb, isLast: boolean) => isLast ? {} : {
    onDragOver: (e: React.DragEvent) => {
      if (!isInternalDrag(e)) return;
      e.preventDefault();
      e.dataTransfer.dropEffect = "move";
      setDropCrumb(crumb.path);
    },
    onDragLeave: () => setDropCrumb((cur) => (cur === crumb.path ? null : cur)),
    onDrop: (e: React.DragEvent) => {
      e.preventDefault();
      setDropCrumb(null);
      const names = readDraggedNames(e);
      if (names.length > 0) onDropOnCrumb(names, crumb.id);
    },
  };

  const renderCrumb = (crumb: Crumb, index: number) => {
    const isLast = crumb === crumbs[crumbs.length - 1];
    return (
      <li key={`${crumb.id ?? "root"}:${crumb.path}`} className="flex items-center min-w-0 shrink first:shrink-0 last:shrink-[0.25]">
        {index > 0 && <BreadcrumbSeparator />}
        <BreadcrumbButton
          onClick={() => onNavigateCrumb(crumb)}
          current={isLast}
          drop={dropCrumb === crumb.path ? "ok" : null}
          title={crumb.name}
          {...crumbDropProps(crumb, isLast)}
        >
          {crumb.name}
        </BreadcrumbButton>
      </li>
    );
  };

  const overflowMenuEl = (
    <ContextMenu ref={overflowMenu.menuRef} isOpen={overflowMenu.contextMenu.isOpen} position={overflowMenu.contextMenu.position} onClose={overflowMenu.closeContextMenu}>
      {(overflowMenu.contextMenu.data ?? []).map((crumb) => (
        <ContextMenuItem
          key={crumb.path}
          icon={Folder}
          label={crumb.name}
          onClick={() => { overflowMenu.closeContextMenu(); onNavigateCrumb(crumb); }}
        />
      ))}
    </ContextMenu>
  );

  const treeButton = onMenuClick && (
    <ToolbarButton
      label={t("open_folder_tree")}
      onClick={onMenuClick}
      aria-expanded={menuOpen}
    >
      <Menu />
    </ToolbarButton>
  );

  if (selection) {
    return (
      <div role="toolbar" aria-label={t("selection_actions")} data-surface="sel" className={cn("xs-pane", headerClass)}>
        {/* Where you are stays, so another folder is a click away while something is ticked (pim-p3-11). */}
        {treeButton}
        <nav aria-label={t("breadcrumbs")} className="min-w-0 shrink max-w-[40%] me-1" data-testid="selection-breadcrumbs">
          <ol className="flex items-center min-w-0">
            {crumbs.length > 1 && (
              <li className="flex items-center shrink-0">
                <BreadcrumbMoreButton
                  aria-label={t("show_path")}
                  aria-haspopup="menu"
                  onClick={(e) => overflowMenu.openContextMenuFrom(e.currentTarget, crumbs.slice(0, -1))}
                />
              </li>
            )}
            {crumbs.slice(-1).map((c) => renderCrumb(c, crumbs.length > 1 ? 1 : 0))}
          </ol>
        </nav>
        <div className="flex h-5 me-1 shrink-0" aria-hidden="true"><Separator orientation="vertical" /></div>
        <IconButton label={t("clear_selection")} onClick={selection.onClear}>
          <X />
        </IconButton>
        <Text size="md" weight="medium" className="me-2 whitespace-nowrap" aria-live="polite">
          {t("selected_count", { count: selection.count })}
        </Text>
        <div className="flex items-center gap-0.5 min-w-0 overflow-x-auto">
          {selection.trash ? (
            <>
              {selection.onRestore && (
                <ToolButton icon={RotateCcw} label={t("restore")} onClick={selection.onRestore} compact />
              )}
              <ToolButton icon={Trash2} label={t("delete_forever")} onClick={selection.onDelete} compact destructive />
            </>
          ) : (
          <>
          {/* All icons with a tooltip, as in Mail's selection bar: one kind of button. */}
          {selection.canOpen && (
            <ToolButton icon={FolderOpen} label={t("open")} onClick={selection.onOpen} compact />
          )}
          {selection.fileCount > 0 && (
            <ToolButton icon={Download} label={t("download")} onClick={selection.onDownload} compact />
          )}
          {selection.canShare && (
            <ToolButton icon={Share2} label={tMenu("files_share_button")} onClick={selection.onShare} compact />
          )}
          {selection.canRename && (
            <ToolButton icon={Pencil} label={t("rename")} onClick={selection.onRename} compact />
          )}
          {selection.onMoveTo && (
            <ToolButton icon={FolderInput} label={t("move_to")} onClick={selection.onMoveTo} compact />
          )}
          <ToolButton icon={Scissors} label={t("cut")} onClick={selection.onCut} compact />
          <ToolButton icon={Copy} label={t("copy")} onClick={selection.onCopy} compact />
          {!compact && <ToolButton icon={Trash2} label={t("delete")} onClick={selection.onDelete} compact destructive />}
          {!compact && <SelectionPluginActions files={selection.pluginFiles} mimeType={selection.pluginMimeType} />}
          </>
          )}
        </div>
        {/* Outside the scrolling row, so Delete and the "more" button never scroll out of sight. */}
        {compact && !selection.trash && <ToolButton icon={Trash2} label={t("delete")} onClick={selection.onDelete} compact destructive />}
        {compact && !selection.trash && <SelectionPluginActions files={selection.pluginFiles} mimeType={selection.pluginMimeType} overflow />}
        <div className="flex-1" />
        {!narrow && <DetailsToggle showDetails={showDetails} onToggle={onToggleDetails} label={t("details")} />}
        {toggleSlot}
        {overflowMenuEl}
      </div>
    );
  }

  const searchField = (
    <ToolbarSearch
      ref={searchInputRef}
      className={compact ? "flex-1" : "w-56"}
      role="searchbox"
      aria-label={t("search_placeholder")}
      placeholder={t("search_placeholder")}
      autoComplete="off"
      shortcut="/"
      value={searchQuery}
      onChange={(e) => onSearchChange(e.target.value)}
      onKeyDown={(e) => {
        if (e.key === "Escape") {
          onSearchChange("");
          if (compact) setSearchOpen(false);
          (e.target as HTMLInputElement).blur();
        }
      }}
      autoFocus={compact}
      onClear={() => { onSearchChange(""); if (compact) setSearchOpen(false); }}
      clearLabel={t("clear_search")}
      alwaysShowClear={compact}
    />
  );


  if (compact && searchOpen && !toolsHidden) {
    return (
      <div className={headerClass}>
        {searchField}
      </div>
    );
  }

  return (
    <div role="toolbar" aria-label={t("toolbar")} className={headerClass}>
      {treeButton}

      <nav aria-label={t("breadcrumbs")} className="flex-1 min-w-0">
        <ol className="flex items-center min-w-0">
          {!onlyLast && visible.slice(0, 1).map((c) => renderCrumb(c, 0))}
          {accountLabel && !onlyLast && (
            <li className="flex items-center min-w-0 shrink-0">
              <BreadcrumbSeparator />
              <BreadcrumbButton onClick={onNavigateAccountRoot} title={accountLabel}>
                {accountLabel}
              </BreadcrumbButton>
            </li>
          )}
          {hidden.length > 0 && (
            <li className="flex items-center shrink-0">
              {!onlyLast && <BreadcrumbSeparator />}
              <BreadcrumbMoreButton
                aria-label={t("show_path")}
                aria-haspopup="menu"
                onClick={(e) => overflowMenu.openContextMenuFrom(e.currentTarget, hidden)}
              />
            </li>
          )}
          {(onlyLast ? visible : visible.slice(1)).map((c, i) => renderCrumb(c, i + 1))}
        </ol>
      </nav>

      {!toolsHidden && (
        <div ref={toolsRef} className="flex items-center gap-1 shrink-0">
          {emptyTrash && (
            <Button
              variant="danger"
              size="xs"
              onClick={emptyTrash.onEmpty}
              disabled={emptyTrash.disabled}
              title={t("empty_trash")}
              leadingIcon={<Trash2 className="xs-ic" aria-hidden="true" />}
            >
              <span className={cn(compact && "sr-only")}>{t("empty_trash")}</span>
            </Button>
          )}
          {clipboardCount > 0 && (
            <Button variant="outline" size="xs" onClick={onPaste} title={t("paste_here")} leadingIcon={<Clipboard className="xs-ic" aria-hidden="true" />}>
              <span className={cn(compact && "sr-only")}>{t("paste_count", { count: clipboardCount })}</span>
            </Button>
          )}
          {compact ? (
            <ToolbarButton label={t("search_placeholder")} onClick={() => setSearchOpen(true)}>
              <Search />
            </ToolbarButton>
          ) : searchField}
          {!narrow && <ToolbarButton
            label={t("sort_by")}
            active={sortMenu.contextMenu.isOpen}
            aria-haspopup="menu"
            aria-expanded={sortMenu.contextMenu.isOpen}
            onMouseDown={(e) => { if (sortMenu.contextMenu.isOpen) e.stopPropagation(); }}
            onClick={(e) => {
              if (sortMenu.contextMenu.isOpen) sortMenu.closeContextMenu();
              else sortMenu.openContextMenuFrom(e.currentTarget, null, "end");
            }}
          >
            <ArrowUpDown />
          </ToolbarButton>}
          {!narrow && (
            <SegmentedControl
              size="sm"
              className="shrink-0"
              aria-label={t("view_mode")}
              value={viewMode}
              onValueChange={onViewModeChange}
              options={[
                { value: "list", label: t("list_view"), icon: <LayoutList className="xs-ic" aria-hidden="true" />, iconOnly: true },
                { value: "grid", label: t("grid_view"), icon: <LayoutGrid className="xs-ic" aria-hidden="true" />, iconOnly: true },
              ]}
            />
          )}
          {!compact && (
            <ToolbarButton label={t("refresh")} onClick={onRefresh} disabled={isLoading}>
              {isLoading ? <Spinner size="sm" tone="current" /> : <RefreshCw />}
            </ToolbarButton>
          )}
          {!narrow && <DetailsToggle showDetails={showDetails} onToggle={onToggleDetails} label={t("details")} />}
          {toggleSlot}
          <PhoneHeaderActions
            below="md"
            menuItems={(close) => (
              <>
                {narrow && <ContextMenuItem icon={ArrowUpDown} label={t("sort_by")} onClick={() => { close(); if (toolsRef.current) sortMenu.openContextMenuFrom(toolsRef.current, null, "end"); }} />}
                {narrow && (viewMode === "list"
                  ? <ContextMenuItem icon={LayoutGrid} label={t("grid_view")} onClick={() => { close(); onViewModeChange("grid"); }} />
                  : <ContextMenuItem icon={LayoutList} label={t("list_view")} onClick={() => { close(); onViewModeChange("list"); }} />)}
                {narrow && <ContextMenuItem icon={PanelRight} label={t("details")} onClick={() => { close(); onToggleDetails(); }} />}
                {/* The phone header has no room for Refresh as a button. */}
                <ContextMenuItem icon={RefreshCw} label={t("refresh")} onClick={() => { close(); onRefresh(); }} disabled={isLoading} />
              </>
            )}
          />
        </div>
      )}

      <ContextMenu ref={sortMenu.menuRef} isOpen={sortMenu.contextMenu.isOpen} position={sortMenu.contextMenu.position} onClose={sortMenu.closeContextMenu}>
        {([["name", t("name")], ["modified", t("modified")], ["size", t("size")]] as const).map(([key, label]) => (
          <SortItem
            key={key}
            label={label}
            checked={sortKey === key}
            onClick={() => { onSortChange(key, sortKey === key ? sortDir : key === "name" ? "asc" : "desc"); sortMenu.closeContextMenu(); }}
          />
        ))}
        <ContextMenuSeparator />
        <SortItem
          icon={ArrowUp}
          label={t("settings_ascending")}
          checked={sortDir === "asc"}
          onClick={() => { onSortChange(sortKey, "asc"); sortMenu.closeContextMenu(); }}
        />
        <SortItem
          icon={ArrowDown}
          label={t("settings_descending")}
          checked={sortDir === "desc"}
          onClick={() => { onSortChange(sortKey, "desc"); sortMenu.closeContextMenu(); }}
        />
      </ContextMenu>

      {overflowMenuEl}
    </div>
  );
}

function ToolButton({ icon: Icon, label, onClick, compact, destructive }: {
  icon: React.ComponentType<{ className?: string }>;
  label: string;
  onClick: () => void;
  compact?: boolean;
  destructive?: boolean;
}) {
  return (
    <Button
      variant={destructive ? "danger-ghost" : "ghost"}
      size={compact ? "icon-sm" : "xs"}
      className="shrink-0"
      onClick={onClick}
      aria-label={label}
      title={label}
    >
      <Icon className="xs-ic" />
      {!compact && <span>{label}</span>}
    </Button>
  );
}

function DetailsToggle({ showDetails, onToggle, label }: { showDetails: boolean; onToggle: () => void; label: string }) {
  return (
    <ToolbarButton label={label} active={showDetails} onClick={onToggle} aria-pressed={showDetails}>
      <PanelRight />
    </ToolbarButton>
  );
}

function SortItem({ label, checked, onClick }: {
  label: string;
  checked: boolean;
  onClick: () => void;
  icon?: React.ComponentType<{ className?: string }>;
}) {
  return <ContextMenuCheckItem kind="radio" label={label} checked={checked} onClick={onClick} />;
}

/**
 * Plugin buttons in the selection toolbar, icon-only like the app's own. On
 * phones the toolbar has no room for them: they go behind one "more" button.
 */
function SelectionPluginActions({ files, mimeType, overflow }: { files: FileResourceView[]; mimeType?: string; overflow?: boolean }) {
  const context = useMemo(() => ({ files }), [files]);
  return <PluginActions surface="file-actions" context={context} mimeType={mimeType} compact overflow={overflow} className="flex-nowrap gap-0.5 flex-shrink-0" />;
}
