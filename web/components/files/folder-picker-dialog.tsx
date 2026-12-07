"use client";

import { useMemo, useState } from "react";
import { useTranslations } from "next-intl";
import { Folder, FolderOpen, FolderPlus, HardDrive } from "@/components/icons";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Tree, type TreeNode } from "@/components/ui/tree";

export interface PickerFolder {
  id: string;
  name: string;
  parentId: string | null;
}

interface FolderPickerDialogProps {
  isOpen: boolean;
  onClose: () => void;
  /** Called with the chosen folder; null is the root ("My files"). */
  onPick: (folderId: string | null) => void;
  title: string;
  confirmText: string;
  /** Every folder of the drive; the tree is built from their parent links. */
  folders: PickerFolder[];
  /** Folders that can't be picked, with what is below them (what is being moved). */
  excludeIds?: Set<string>;
  /** The folder that is pre-selected and can't be picked (where the items already are). */
  currentId?: string | null;
  /** A folder selected and ready to pick when the dialog opens; null is My files. */
  initialSelectedId?: string | null;
  /**
   * Offers "New folder" in the selected folder: makes it and answers it (or null), and the
   * caller adds it to `folders`; it's selected then. `newFolderName` is the name it starts with.
   */
  onCreateFolder?: (parentId: string | null, name: string) => Promise<PickerFolder | null>;
  newFolderName?: string;
}

const ROOT = "";
/** My files in the tree: a key no folder id can be (JMAP ids are URL-safe base64 characters only). */
const ROOT_KEY = "@root";
const toKey = (id: string) => (id === ROOT ? ROOT_KEY : id);
const fromKey = (key: string) => (key === ROOT_KEY ? ROOT : key);

/**
 * Picks a folder of the user's drive, e.g. to move items there: the folder
 * tree with My files at the top, browsed with the mouse or the arrow keys.
 */
export function FolderPickerDialog({
  isOpen, onClose, onPick, title, confirmText, folders, excludeIds, currentId = null, initialSelectedId, onCreateFolder, newFolderName = "",
}: FolderPickerDialogProps) {
  const t = useTranslations("files");
  const [selected, setSelected] = useState<string | null>(
    initialSelectedId === undefined ? null : (initialSelectedId ?? ROOT),
  );
  const [expanded, setExpanded] = useState<Set<string>>(() => new Set([ROOT]));
  /** The name of a folder being made, or null while nobody is. */
  const [making, setMaking] = useState<string | null>(null);
  const [makeBusy, setMakeBusy] = useState(false);
  const [makeFailed, setMakeFailed] = useState(false);

  const childrenOf = useMemo(() => {
    const map = new Map<string, PickerFolder[]>();
    for (const folder of folders) {
      if (excludeIds?.has(folder.id)) continue;
      const key = folder.parentId ?? ROOT;
      const list = map.get(key) ?? [];
      list.push(folder);
      map.set(key, list);
    }
    for (const list of map.values()) list.sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
    return map;
  }, [folders, excludeIds]);

  // The tree: My files at the top, every folder below its parent. The root's id is "" in state;
  // the tree gets a key that can't be a folder id.
  const items = useMemo<TreeNode[]>(() => {
    const build = (parent: string): TreeNode[] | undefined => {
      const list = childrenOf.get(parent);
      if (!list?.length) return undefined;
      return list.map((folder) => {
        const children = build(folder.id);
        return {
          id: folder.id,
          label: folder.name,
          icon: children && expanded.has(folder.id) ? <FolderOpen className="xs-ic" /> : <Folder className="xs-ic" />,
          disabled: folder.id === (currentId ?? ROOT) || undefined,
          children,
        };
      });
    };
    return [{
      id: ROOT_KEY,
      label: t("my_files"),
      icon: <HardDrive className="xs-ic" />,
      disabled: (currentId ?? ROOT) === ROOT || undefined,
      children: build(ROOT),
    }];
  }, [childrenOf, expanded, currentId, t]);

  const current = currentId ?? ROOT;
  const canPick = selected !== null && selected !== current;

  const pick = () => {
    if (!canPick) return;
    onPick(selected === ROOT ? null : selected);
    onClose();
  };

  const make = () => {
    const name = making?.trim();
    if (!onCreateFolder || !name || makeBusy) return;
    const parent = selected === null || selected === ROOT ? null : selected;
    setMakeBusy(true);
    setMakeFailed(false);
    void onCreateFolder(parent, name).then((folder) => {
      if (!folder) {
        setMakeFailed(true);
        return;
      }
      setMaking(null);
      setExpanded((prev) => new Set(prev).add(parent ?? ROOT));
      setSelected(folder.id);
    }, () => setMakeFailed(true)).finally(() => setMakeBusy(false));
  };

  return (
    <Dialog
      isOpen={isOpen}
      onClose={onClose}
      title={title}
      onSubmit={(e) => { e.preventDefault(); pick(); }}
      footer={
        <>
          {onCreateFolder && making === null && (
            <Button type="button" variant="ghost" className="me-auto" leadingIcon={<FolderPlus className="xs-ic" />} onClick={() => { setMakeFailed(false); setMaking(newFolderName); }} data-testid="folder-picker-new">
              {t("new_folder")}
            </Button>
          )}
          <Button type="button" variant="outline" onClick={onClose}>{t("cancel")}</Button>
          <Button type="submit" disabled={!canPick}>{confirmText}</Button>
        </>
      }
    >
      {making !== null && (
        <div className="mt-4 flex items-center gap-2">
          <div className="flex-1 min-w-0">
          <Input
            autoFocus
            aria-label={t("new_folder")}
            value={making}
            onChange={(e) => setMaking(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") { e.preventDefault(); make(); }
              if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); setMaking(null); }
            }}
            size="sm"
            data-testid="folder-picker-new-name"
          />
          </div>
          <Button type="button" size="sm" disabled={!making.trim() || makeBusy} onClick={make}>{t("create")}</Button>
          <Button type="button" size="sm" variant="ghost" onClick={() => setMaking(null)}>{t("cancel")}</Button>
        </div>
      )}
      {makeFailed && (
        <div className="mt-2">
          <p role="alert" className="xs-error">{t("create_folder_error")}</p>
        </div>
      )}
      {/* The scroll box is layout; the tree is the library's (selection follows the arrow keys, Enter or a double click picks). */}
      <div className="mt-4 max-h-80 overflow-y-auto">
        <Tree
          label={t("folders")}
          items={items}
          selectedId={toKey(selected ?? current)}
          onSelect={(key) => setSelected(fromKey(key))}
          expanded={Array.from(expanded, toKey)}
          onExpandedChange={(keys) => setExpanded(new Set(keys.map(fromKey)))}
          selectionFollowsFocus
          onActivate={(key) => {
            const id = fromKey(key);
            if (id === current) return;
            onPick(id === ROOT ? null : id);
            onClose();
          }}
        />
      </div>
    </Dialog>
  );
}
