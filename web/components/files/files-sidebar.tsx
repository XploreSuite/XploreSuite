"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import {
  Plus, HardDrive, File, Folder, FolderOpen, Star, StarOff,
  Clock, Share2, Upload, FolderUp, FolderPlus, FilePlus, Pencil, Trash2, Download, Eye, X, FolderSearch, FolderInput,
} from "@/components/icons";
import { isTrashLocation } from "@/lib/files-trash";
import { IconButton } from "@/components/ui/icon-button";
import { SidebarNav, SidebarNavButton, SidebarNavHeader, SidebarNavRow, SidebarNavTwisty } from "@/components/ui/sidebar-nav";
import { Text } from "@/components/ui/text";
import { ContextMenu, ContextMenuItem, ContextMenuSeparator } from "@/components/ui/context-menu";
import { useContextMenu } from "@/hooks/use-context-menu";
import { sharedFilePages, type FileResource } from "@/stores/file-store";
import { getFileIconByName } from "@/components/files/file-icons";
import { isInternalDrag, readDraggedNames } from "@/components/files/file-item-parts";
import { AccountScopeLabel } from "@/components/layout/account-scope-label";

const COLLAPSED_KEY = "files-sidebar-collapsed";
const RECENT_LIMIT = 8;

function loadCollapsed(): Record<string, boolean> {
  try {
    const v = localStorage.getItem(COLLAPSED_KEY);
    return v ? JSON.parse(v) : {};
  } catch {
    return {};
  }
}

// The library rows (SidebarNavRow: 32px, 44px on touch), indented as the mail folder tree:
// 8px, then 12px a level, then the 20px expander slot.
const ROW_PX_BASE = 8;
const INDENT_STEP = 12;
const rowStyle = (depth: number) => ({
  paddingBlock: "var(--density-sidebar-py, 4px)",
  paddingInlineStart: `${ROW_PX_BASE + depth * INDENT_STEP}px`,
});

/** The 20px slot of a row without an expander, so the icons line up. */
function TwistyGap() {
  return <span className="xs-sidenav-twisty-gap" aria-hidden="true" />;
}

type MenuTarget =
  | { kind: "root" }
  | { kind: "folder"; folder: FileResource; path: string }
  | { kind: "favorite"; path: string }
  | { kind: "recent"; id: string };

/** What a "new" or "upload" entry in a folder's menu creates there. */
export type CreateKind = "folder" | "text" | "files" | "dir";

export interface FilesSidebarProps {
  currentParentId: string | null;
  currentPath: string;
  /** Every known folder; the tree is built from their parent links. */
  allFolders: FileResource[];
  sharedRoots: FileResource[];
  favorites: string[];
  recentFiles: { name: string; id: string; timestamp: number }[];
  /** Hide the "+" menu, e.g. while browsing a folder the user may not write to. */
  canCreate: boolean;
  onNavigate: (path: string, resourceId?: string | null) => void;
  onOpenRecent: (id: string) => void;
  onUploadFiles: () => void;
  onUploadFolder: () => void;
  onNewFolder: () => void;
  onNewTextFile: () => void;
  /** The label of the new-file entries: "New file" when documents can be made too (#1393). */
  newFileLabel?: string;
  onToggleFavorite: (path: string) => void;
  /** Move dragged items from the open folder into a folder (null = the root). */
  onDropItems: (names: string[], targetId: string | null) => void;
  canShare: (resource: FileResource) => boolean;
  onShare: (resource: FileResource) => void;
  /** Open a folder, then start creating or uploading there. */
  onCreateIn: (path: string, id: string | null, kind: CreateKind) => void;
  onRenameFolder: (folder: FileResource) => void;
  /** Move to… for a folder of the own drive. */
  onMoveFolder?: (folder: FileResource) => void;
  /** Download a folder as a zip. */
  onDownloadFolder?: (folder: FileResource) => void;
  onDeleteFolder: (folder: FileResource) => void;
  /** Open the folder holding a recent file, with the file selected. */
  onRevealRecent: (id: string) => void;
  /** Left out when a device policy turned downloads off. */
  onDownloadRecent?: (id: string) => void;
  onRemoveRecent: (id: string) => void;
  /** Items in the trash; the entry shows their number. */
  trashCount?: number;
  onOpenTrash?: () => void;
  /** Delete items dragged onto the trash entry. */
  onDropToTrash?: (names: string[]) => void;
}

export function FilesSidebar({
  currentParentId,
  currentPath,
  allFolders,
  sharedRoots,
  favorites,
  recentFiles,
  canCreate,
  onNavigate,
  onOpenRecent,
  onUploadFiles,
  onUploadFolder,
  onNewFolder,
  onNewTextFile,
  newFileLabel,
  onToggleFavorite,
  onDropItems,
  canShare,
  onShare,
  onCreateIn,
  onRenameFolder,
  onMoveFolder,
  onDownloadFolder,
  onDeleteFolder,
  onRevealRecent,
  onDownloadRecent,
  onRemoveRecent,
  trashCount = 0,
  onOpenTrash,
  onDropToTrash,
}: FilesSidebarProps) {
  const t = useTranslations("files");
  const tMenu = useTranslations("menuAudit");
  const newMenu = useContextMenu<null>();
  const itemMenu = useContextMenu<MenuTarget>();
  const newButtonRef = useRef<HTMLButtonElement>(null);
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>(loadCollapsed);
  const [expanded, setExpanded] = useState<Set<string>>(new Set());
  const [dropTarget, setDropTarget] = useState<string | null>(null);

  const toggleSection = useCallback((key: string) => {
    setCollapsed((prev) => {
      const next = { ...prev, [key]: !prev[key] };
      try { localStorage.setItem(COLLAPSED_KEY, JSON.stringify(next)); } catch { /* ignore */ }
      return next;
    });
  }, []);

  const childrenByParent = useMemo(() => {
    const map = new Map<string | null, FileResource[]>();
    for (const folder of allFolders) {
      // Shared roots are listed in their own section, never under My files.
      if (folder.isShared && (folder.parentId ?? null) === null) continue;
      const key = folder.parentId ?? null;
      const list = map.get(key);
      if (list) list.push(folder);
      else map.set(key, [folder]);
    }
    for (const list of map.values()) list.sort((a, b) => a.name.localeCompare(b.name));
    return map;
  }, [allFolders]);

  // Open the tree down to the folder on screen.
  useEffect(() => {
    if (!currentParentId) return;
    const parentOf = new Map(allFolders.map((f) => [f.id, f.parentId ?? null]));
    const chain: string[] = [];
    for (let id = parentOf.get(currentParentId) ?? null; id != null; id = parentOf.get(id) ?? null) {
      chain.push(id);
    }
    if (chain.length === 0) return;
    setExpanded((prev) => {
      if (chain.every((id) => prev.has(id))) return prev;
      const next = new Set(prev);
      chain.forEach((id) => next.add(id));
      return next;
    });
  }, [currentParentId, allFolders]);

  const toggleExpanded = useCallback((id: string) => {
    setExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }, []);

  const dropProps = (key: string, targetId: string | null) => ({
    onDragOver: (e: React.DragEvent) => {
      if (!isInternalDrag(e) || targetId === currentParentId) return;
      e.preventDefault();
      e.dataTransfer.dropEffect = "move";
      setDropTarget(key);
    },
    onDragLeave: () => setDropTarget((cur) => (cur === key ? null : cur)),
    onDrop: (e: React.DragEvent) => {
      if (!isInternalDrag(e)) return;
      e.preventDefault();
      e.stopPropagation();
      setDropTarget(null);
      const names = readDraggedNames(e);
      if (names.length > 0) onDropItems(names, targetId);
    },
  });

  const renderFolder = (folder: FileResource, parentPath: string, depth: number): React.ReactNode => {
    const path = parentPath === "/" ? `/${folder.name}` : `${parentPath}/${folder.name}`;
    const children = childrenByParent.get(folder.id) ?? [];
    const isOpen = expanded.has(folder.id);
    const active = folder.id === currentParentId;
    const Icon = isOpen && children.length > 0 ? FolderOpen : Folder;
    return (
      <div key={folder.id} role="listitem">
        <SidebarNavRow
          current={active}
          drop={dropTarget === folder.id ? "ok" : null}
          style={rowStyle(depth)}
          onContextMenu={(e) => itemMenu.openContextMenu(e, { kind: "folder", folder, path })}
          {...dropProps(folder.id, folder.id)}
        >
          {children.length > 0 ? (
            <SidebarNavTwisty
              onClick={() => toggleExpanded(folder.id)}
              expanded={isOpen}
              label={isOpen ? t("collapse_folder", { name: folder.name }) : t("expand_folder", { name: folder.name })}
            />
          ) : (
            <TwistyGap />
          )}
          <SidebarNavButton
            onClick={() => onNavigate(path, folder.id)}
            aria-current={active ? "page" : undefined}
            className="self-stretch"
            title={folder.ownerName ? t("shared_by", { name: folder.ownerName }) : folder.name}
          >
            <span className="xs-sidenav-glyph"><Icon className="xs-ic" data-tint={folder.isShared ? "shared" : undefined} aria-hidden="true" /></span>
            <span className="xs-sidenav-lbl">{folder.name}</span>
          </SidebarNavButton>
        </SidebarNavRow>
        {isOpen && children.length > 0 && (
          <div role="list">{children.map((child) => renderFolder(child, path, depth + 1))}</div>
        )}
      </div>
    );
  };

  // The library's section heading (the theme's heading style), as in mail and contacts.
  const sectionHeader = (key: string, label: string, icon: React.ReactNode) => (
    <SidebarNavHeader
      label={label}
      icon={icon}
      expanded={!collapsed[key]}
      onToggle={() => toggleSection(key)}
      className="px-1"
    />
  );

  const rootFolders = childrenByParent.get(null) ?? [];
  const sharedFolders = sharedRoots.filter((r) => r.isDirectory);
  // Files shared on their own sit in no shared folder; each owner's are
  // listed on one page.
  const sharedPages = sharedFilePages(sharedRoots);
  const recent = recentFiles.slice(0, RECENT_LIMIT);
  const menuTarget = itemMenu.contextMenu.isOpen ? itemMenu.contextMenu.data : null;
  const run = (action: () => void) => {
    itemMenu.closeContextMenu();
    action();
  };
  // Folders shared with the user only take new items when the owner allows it.
  const mayWrite = (folder: FileResource) => !folder.isShared || !!folder.myRights?.mayAddChildren;
  const createItems = (path: string, id: string | null) => (
    <>
      <ContextMenuSeparator />
      <ContextMenuItem icon={FolderPlus} label={tMenu("files_new_folder")} onClick={() => run(() => onCreateIn(path, id, "folder"))} />
      <ContextMenuItem icon={FilePlus} label={newFileLabel ?? tMenu("files_new_text_file")} onClick={() => run(() => onCreateIn(path, id, "text"))} />
      <ContextMenuItem icon={Upload} label={tMenu("files_upload_files")} onClick={() => run(() => onCreateIn(path, id, "files"))} />
      <ContextMenuItem icon={FolderUp} label={tMenu("files_upload_folder")} onClick={() => run(() => onCreateIn(path, id, "dir"))} />
    </>
  );

  return (
    <div data-surface="surface2" className="xs-pane flex flex-col h-full">
      {/* Same h-14 box as the mail sidebar's account switcher, so the apps line up. */}
      <div className="px-3 h-14 box-content border-b flex items-center justify-between flex-shrink-0">
        {/* Which account it shows, when there are several: the address, which switches. */}
        <div className="flex min-w-0 flex-col">
          <Text size="md" weight="semibold" truncate>{t("title")}</Text>
          <AccountScopeLabel />
        </div>
        {canCreate && (
          <IconButton
            ref={newButtonRef}
            label={t("new")}
            className="flex-shrink-0"
            aria-haspopup="menu"
            aria-expanded={newMenu.contextMenu.isOpen}
            onMouseDown={(e) => { if (newMenu.contextMenu.isOpen) e.stopPropagation(); }}
            onClick={(e) => {
              if (newMenu.contextMenu.isOpen) newMenu.closeContextMenu();
              else newMenu.openContextMenuFrom(e.currentTarget, null, "end");
            }}
          >
            <Plus />
          </IconButton>
        )}
      </div>

      <SidebarNav label={t("folders")} className="flex-1 overflow-y-auto">
        <div>
          <SidebarNavRow
            current={currentPath === "/" && currentParentId === null}
            drop={dropTarget === "__root__" ? "ok" : null}
            style={rowStyle(0)}
            onContextMenu={(e) => itemMenu.openContextMenu(e, { kind: "root" })}
            {...dropProps("__root__", null)}
          >
            {rootFolders.length > 0 ? (
              <SidebarNavTwisty
                onClick={() => toggleSection("tree")}
                expanded={!collapsed.tree}
                label={collapsed.tree ? t("expand_folder", { name: t("my_files") }) : t("collapse_folder", { name: t("my_files") })}
              />
            ) : (
              <TwistyGap />
            )}
            <SidebarNavButton
              onClick={() => onNavigate("/", null)}
              aria-current={currentPath === "/" && currentParentId === null ? "page" : undefined}
              className="self-stretch"
            >
              <span className="xs-sidenav-glyph"><HardDrive className="xs-ic" aria-hidden="true" /></span>
              <span className="xs-sidenav-lbl">{t("my_files")}</span>
            </SidebarNavButton>
          </SidebarNavRow>
          {!collapsed.tree && rootFolders.length > 0 && (
            <div role="list" aria-label={t("my_files")}>{rootFolders.map((folder) => renderFolder(folder, "/", 1))}</div>
          )}
        </div>

        {favorites.length > 0 && (
          <div className="mt-3">
            {sectionHeader("starred", t("favorites"), null)}
            {!collapsed.starred && favorites.map((path) => (
              <SidebarNavRow
                key={path}
                current={currentPath === path}
                style={rowStyle(0)}
                onContextMenu={(e) => itemMenu.openContextMenu(e, { kind: "favorite", path })}
              >
                <TwistyGap />
                <SidebarNavButton
                  onClick={() => onNavigate(path)}
                  aria-current={currentPath === path ? "page" : undefined}
                  className="self-stretch"
                  title={path}
                >
                  <span className="xs-sidenav-glyph xs-sidenav-tagic"><Star className="xs-ic" data-tint="important" aria-hidden="true" /></span>
                  <span className="xs-sidenav-lbl">{path === "/" ? t("my_files") : path.split("/").pop()}</span>
                </SidebarNavButton>
              </SidebarNavRow>
            ))}
          </div>
        )}

        {recent.length > 0 && (
          <div className="mt-3">
            {sectionHeader("recent", t("recent"), null)}
            {!collapsed.recent && recent.map((entry) => (
              <SidebarNavRow
                key={entry.id}
                style={rowStyle(0)}
                onContextMenu={(e) => itemMenu.openContextMenu(e, { kind: "recent", id: entry.id })}
              >
                <TwistyGap />
                <SidebarNavButton onClick={() => onOpenRecent(entry.id)} className="self-stretch" title={entry.name}>
                  {/* Not a .xs-sidenav-glyph: that draws its icon muted, and the file type keeps its colour. */}
                  <span className="flex shrink-0">{getFileIconByName(entry.name, "xs")}</span>
                  <span className="xs-sidenav-lbl">{entry.name}</span>
                </SidebarNavButton>
              </SidebarNavRow>
            ))}
          </div>
        )}

        {(sharedFolders.length > 0 || sharedPages.length > 0) && (
          <div className="mt-3">
            {sectionHeader("shared", t("shared_with_me"), <Share2 className="xs-ic" data-size="xs" aria-hidden="true" />)}
            {!collapsed.shared && (
            <div role="list" aria-label={t("shared_with_me")}>
            {sharedFolders.map((folder) => renderFolder(folder, "/", 1))}
            {sharedPages.map((page) => {
              const name = t("shared_files_from", { name: page.ownerName });
              const active = page.id === currentParentId;
              return (
                <div key={page.id} role="listitem">
                  <SidebarNavRow current={active} style={rowStyle(1)}>
                    <TwistyGap />
                    <SidebarNavButton
                      onClick={() => onNavigate(`/${name}`, page.id)}
                      aria-current={active ? "page" : undefined}
                      className="self-stretch"
                      title={t("shared_by", { name: page.ownerName })}
                    >
                      <span className="xs-sidenav-glyph"><File className="xs-ic" data-tint="shared" aria-hidden="true" /></span>
                      <span className="xs-sidenav-lbl">{name}</span>
                    </SidebarNavButton>
                  </SidebarNavRow>
                </div>
              );
            })}
            </div>
            )}
          </div>
        )}

        {onOpenTrash && (
          <div className="mt-3">
            <SidebarNavRow
              current={isTrashLocation(currentParentId)}
              drop={dropTarget === "__trash__" ? "ok" : null}
              style={rowStyle(0)}
              onDragOver={(e) => {
                if (!isInternalDrag(e) || !onDropToTrash || isTrashLocation(currentParentId)) return;
                e.preventDefault();
                e.dataTransfer.dropEffect = "move";
                setDropTarget("__trash__");
              }}
              onDragLeave={() => setDropTarget((cur) => (cur === "__trash__" ? null : cur))}
              onDrop={(e) => {
                if (!isInternalDrag(e) || !onDropToTrash) return;
                e.preventDefault();
                setDropTarget(null);
                const names = readDraggedNames(e);
                if (names.length > 0) onDropToTrash(names);
              }}
            >
              <TwistyGap />
              <SidebarNavButton
                onClick={onOpenTrash}
                aria-current={isTrashLocation(currentParentId) ? "page" : undefined}
                className="self-stretch"
              >
                <span className="xs-sidenav-glyph"><Trash2 className="xs-ic" aria-hidden="true" /></span>
                <span className="xs-sidenav-lbl">{t("trash")}</span>
                {trashCount > 0 && (
                  <span className="xs-sidenav-counts"><span className="xs-sidenav-count">{trashCount}</span></span>
                )}
              </SidebarNavButton>
            </SidebarNavRow>
          </div>
        )}

        {recent.length === 0 && favorites.length === 0 && (
          <Text as="p" size="xs" tone="muted" className="px-4 pt-4 flex items-start gap-1.5">
            <Clock className="xs-ic mt-px" data-size="xs" aria-hidden="true" />
            <span>{t("sidebar_hint")}</span>
          </Text>
        )}
      </SidebarNav>

      <ContextMenu ref={newMenu.menuRef} isOpen={newMenu.contextMenu.isOpen} position={newMenu.contextMenu.position} onClose={newMenu.closeContextMenu}>
        <ContextMenuItem icon={Upload} label={tMenu("files_upload_files")} onClick={() => { newMenu.closeContextMenu(); onUploadFiles(); }} />
        <ContextMenuItem icon={FolderUp} label={tMenu("files_upload_folder")} onClick={() => { newMenu.closeContextMenu(); onUploadFolder(); }} />
        <ContextMenuSeparator />
        <ContextMenuItem icon={FolderPlus} label={tMenu("files_new_folder")} onClick={() => { newMenu.closeContextMenu(); onNewFolder(); }} />
        <ContextMenuItem icon={FilePlus} label={newFileLabel ?? tMenu("files_new_text_file")} onClick={() => { newMenu.closeContextMenu(); onNewTextFile(); }} />
      </ContextMenu>

      <ContextMenu ref={itemMenu.menuRef} isOpen={itemMenu.contextMenu.isOpen} position={itemMenu.contextMenu.position} onClose={itemMenu.closeContextMenu}>
        {menuTarget?.kind === "root" && (
          <>
            <ContextMenuItem icon={FolderOpen} label={t("open")} onClick={() => run(() => onNavigate("/", null))} />
            {canCreate && createItems("/", null)}
          </>
        )}
        {menuTarget?.kind === "folder" && (() => {
          const { folder, path } = menuTarget;
          const starred = favorites.includes(path);
          const writable = mayWrite(folder);
          const isSharedRoot = !!folder.isShared && sharedRoots.some((r) => r.id === folder.id);
          const mayRename = !isSharedRoot && (folder.myRights?.mayRename ?? true);
          const mayDelete = !isSharedRoot && (folder.myRights?.mayDelete ?? true);
          return (
            <>
              <ContextMenuItem icon={FolderOpen} label={t("open")} onClick={() => run(() => onNavigate(path, folder.id))} />
              {writable && createItems(path, folder.id)}
              {/* The list's folder menu in the same order; Cut, Copy and
                  Details act on the list and are left out here (R6). */}
              {(!folder.isShared || canShare(folder)) && <ContextMenuSeparator />}
              {canShare(folder) && (
                <ContextMenuItem icon={Share2} label={tMenu("files_share")} onClick={() => run(() => onShare(folder))} />
              )}
              {!folder.isShared && (
                <ContextMenuItem
                  icon={starred ? StarOff : Star}
                  label={starred ? t("unstar") : t("star")}
                  onClick={() => run(() => onToggleFavorite(path))}
                />
              )}
              <ContextMenuSeparator />
              {mayRename && (
                <ContextMenuItem icon={Pencil} label={t("rename")} onClick={() => run(() => onRenameFolder(folder))} />
              )}
              {onMoveFolder && !folder.isShared && mayRename && (
                <ContextMenuItem icon={FolderInput} label={t("move_to")} onClick={() => run(() => onMoveFolder(folder))} />
              )}
              {onDownloadFolder && (
                <ContextMenuItem icon={Download} label={t("download_zip")} onClick={() => run(() => onDownloadFolder(folder))} />
              )}
              {mayDelete && <ContextMenuSeparator />}
              {mayDelete && (
                <ContextMenuItem icon={Trash2} label={t("delete")} destructive onClick={() => run(() => onDeleteFolder(folder))} />
              )}
            </>
          );
        })()}
        {menuTarget?.kind === "favorite" && (
          <>
            <ContextMenuItem icon={FolderOpen} label={t("open")} onClick={() => run(() => onNavigate(menuTarget.path))} />
            <ContextMenuSeparator />
            <ContextMenuItem icon={StarOff} label={t("unstar")} onClick={() => run(() => onToggleFavorite(menuTarget.path))} />
          </>
        )}
        {menuTarget?.kind === "recent" && (
          <>
            <ContextMenuItem icon={Eye} label={t("open")} onClick={() => run(() => onOpenRecent(menuTarget.id))} />
            <ContextMenuItem icon={FolderSearch} label={t("show_in_folder")} onClick={() => run(() => onRevealRecent(menuTarget.id))} />
            {onDownloadRecent && (
              <ContextMenuItem icon={Download} label={t("download")} onClick={() => run(() => onDownloadRecent(menuTarget.id))} />
            )}
            <ContextMenuSeparator />
            <ContextMenuItem icon={X} label={t("remove_from_recent")} onClick={() => run(() => onRemoveRecent(menuTarget.id))} />
          </>
        )}
      </ContextMenu>
    </div>
  );
}
