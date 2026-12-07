"use client";

import { useEffect, useMemo, useState, type ReactNode } from "react";
import { useTranslations } from "next-intl";
import { AlertCircle, Folder, Users } from "@/components/icons";
import { Breadcrumb, type BreadcrumbItem } from "@/components/ui/breadcrumb";
import { Button } from "@/components/ui/button";
import { DialogPanel } from "@/components/ui/dialog";
import { EmptyState } from "@/components/ui/empty-state";
import { PickerRow } from "@/components/ui/picker-row";
import { SearchField } from "@/components/ui/search-field";
import { Spinner } from "@/components/ui/spinner";
import { Text } from "@/components/ui/text";
import { useFocusTrap } from "@/hooks/use-focus-trap";
import { debug } from "@/lib/debug";
import { formatFileSize } from "@/lib/utils";
import { getFileIconByName } from "@/components/files/file-icons";
import { getFilesSettings } from "@/components/files/files-settings";
import type { IJMAPClient } from "@/lib/jmap/client-interface";
import type { FileNode } from "@/lib/jmap/types";
import { ModalWindow } from "@/components/ui/dialog-surface";

// The level that holds what other people share with the user. JMAP ids are
// base64url (shared ones add an "accountId:" prefix), so "#" never collides.
const SHARED_WITH_ME = "#shared";

const MAX_SEARCH_RESULTS = 200;

interface FilePickerDialogProps {
  /** Client of the account whose files are listed. */
  client: IJMAPClient;
  onClose: () => void;
  /** Called with the chosen files, never folders. */
  onPick: (files: FileNode[]) => void;
}

// A FileNode is a folder iff it has no content blob (see isFolder in the file store).
function isFolder(node: FileNode): boolean {
  return node.blobId == null;
}

function byFolderThenName(a: FileNode, b: FileNode): number {
  if (isFolder(a) !== isFolder(b)) return isFolder(a) ? -1 : 1;
  return a.name.localeCompare(b.name);
}

/**
 * Lets the user pick files from the Files app, for example to attach them to a
 * message (#1179). Lists the whole tree once and browses it locally, so it
 * leaves the Files app's own location and selection alone.
 */
export function FilePickerDialog({ client, onClose, onPick }: FilePickerDialogProps) {
  const t = useTranslations("files");
  const tComposer = useTranslations("email_composer");
  const tCommon = useTranslations("common");
  const [nodes, setNodes] = useState<FileNode[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [trail, setTrail] = useState<{ id: string; name: string }[]>([]);
  const [query, setQuery] = useState("");
  const [selected, setSelected] = useState<Map<string, FileNode>>(() => new Map());
  const [showHidden] = useState(() => getFilesSettings().showHiddenFiles);

  const modalRef = useFocusTrap({ isActive: true, onEscape: onClose, restoreFocus: true });

  useEffect(() => {
    let cancelled = false;
    client.listAllFileNodesAcrossAccounts().then(
      (list) => {
        if (!cancelled) setNodes(list);
      },
      (error) => {
        debug.error("Failed to list files for the picker:", error);
        if (!cancelled) setFailed(true);
      },
    );
    return () => {
      cancelled = true;
    };
  }, [client, attempt]);

  const retry = () => {
    setNodes(null);
    setFailed(false);
    setAttempt((n) => n + 1);
  };

  const byId = useMemo(() => new Map((nodes ?? []).map((n) => [n.id, n])), [nodes]);

  // Shared nodes whose parent the user can't see, as in the Files app's
  // "Shared with me".
  const sharedRoots = useMemo(
    () => (nodes ?? []).filter((n) => n.isShared && (n.parentId == null || !byId.has(n.parentId))),
    [nodes, byId],
  );

  const here = trail.length > 0 ? trail[trail.length - 1].id : null;
  const needle = query.trim().toLowerCase();

  const entries = useMemo(() => {
    if (!nodes) return [];
    if (needle) {
      return nodes
        .filter((n) => !isFolder(n) && n.name.toLowerCase().includes(needle))
        .filter((n) => showHidden || !n.name.startsWith("."))
        .sort(byFolderThenName)
        .slice(0, MAX_SEARCH_RESULTS);
    }
    const level = here === SHARED_WITH_ME
      ? sharedRoots
      : nodes.filter((n) => (n.parentId ?? null) === here && (here !== null || !n.isShared));
    return level.filter((n) => showHidden || !n.name.startsWith(".")).sort(byFolderThenName);
  }, [nodes, needle, here, sharedRoots, showHidden]);

  // Where a search hit lives, e.g. "userb@example.org / Projects".
  const folderPath = (node: FileNode): string => {
    const names: string[] = [];
    const seen = new Set<string>();
    let parent = node.parentId ? byId.get(node.parentId) : undefined;
    while (parent && !seen.has(parent.id)) {
      seen.add(parent.id);
      names.unshift(parent.name);
      parent = parent.parentId ? byId.get(parent.parentId) : undefined;
    }
    if (node.isShared && node.accountName) names.unshift(node.accountName);
    return names.join(" / ");
  };

  const openFolder = (id: string, name: string) => {
    setTrail((prev) => [...prev, { id, name }]);
    setQuery("");
  };

  const toggle = (node: FileNode) => {
    setSelected((prev) => {
      const next = new Map(prev);
      if (next.has(node.id)) next.delete(node.id);
      else next.set(node.id, node);
      return next;
    });
  };

  const folderRow = (key: string, name: string, icon: ReactNode, onOpen: () => void, detail?: string) => (
    <PickerRow key={key} role="button" icon={icon} hint={detail} chevron onClick={onOpen}>
      {name}
    </PickerRow>
  );

  const fileRow = (node: FileNode, detail?: string) => {
    const checked = selected.has(node.id);
    return (
      <PickerRow
        key={node.id}
        role="checkbox"
        aria-checked={checked}
        mark={checked ? "check" : null}
        icon={getFileIconByName(node.name, "sm")}
        hint={<>{detail && <><span>{detail}</span>{" · "}</>}<bdi dir="ltr" className="tabular-nums">{formatFileSize(node.size)}</bdi></>}
        onClick={() => toggle(node)}
      >
        {node.name}
      </PickerRow>
    );
  };

  const sharedBy = (node: FileNode) =>
    here === SHARED_WITH_ME && node.accountName ? t("shared_by", { name: node.accountName }) : undefined;

  let body: ReactNode;
  if (failed) {
    body = (
      <EmptyState
        icon={AlertCircle}
        title={tComposer("files_picker.load_failed")}
        compact
        actions={<Button variant="outline" size="sm" onClick={retry}>{t("retry")}</Button>}
      />
    );
  } else if (!nodes) {
    body = (
      <div className="flex justify-center py-10">
        <Spinner tone="muted" label={t("loading")} />
      </div>
    );
  } else if (entries.length === 0 && !(here === null && !needle && sharedRoots.length > 0)) {
    body = (
      <Text as="p" size="sm" tone="muted" className="py-10 text-center">
        {needle ? t("no_results") : here === null ? t("empty_state_title") : tComposer("files_picker.empty_folder")}
      </Text>
    );
  } else {
    body = (
      <div className="space-y-0.5">
        {here === null && !needle && sharedRoots.length > 0 && folderRow(
          SHARED_WITH_ME,
          t("shared_with_me"),
          <Users className="xs-ic" data-tone="primary" />,
          () => openFolder(SHARED_WITH_ME, t("shared_with_me")),
        )}
        {entries.map((node) =>
          isFolder(node)
            ? folderRow(
                node.id,
                node.name,
                <Folder className="xs-ic" data-tone="primary" />,
                () => openFolder(node.id, node.name),
                sharedBy(node),
              )
            : fileRow(node, needle ? folderPath(node) : sharedBy(node)),
        )}
      </div>
    );
  }

  const crumbs: BreadcrumbItem[] = [
    { id: "#root", label: t("my_files"), onSelect: () => setTrail([]) },
    ...trail.map((crumb, i) => ({ id: crumb.id, label: crumb.name, onSelect: () => setTrail(trail.slice(0, i + 1)) })),
  ];

  return (
    <ModalWindow>
      <div data-modal-backdrop="" className="xs-scrim fixed inset-0 flex items-center justify-center z-50 p-4">
        <DialogPanel
          ref={modalRef}
          title={tComposer("attach_from_files")}
          closeLabel={tCommon("close")}
          onClose={onClose}
          testId="file-picker-dialog"
          className="max-w-lg max-h-[80vh]"
          bodyClassName="flex-1 flex flex-col gap-2"
          footer={
            <>
              <Button variant="outline" onClick={onClose}>{t("cancel")}</Button>
              <Button
                onClick={() => onPick([...selected.values()])}
                disabled={selected.size === 0}
                data-testid="file-picker-attach"
              >
                {tComposer("files_picker.attach", { count: selected.size })}
              </Button>
            </>
          }
        >
          <SearchField
            aria-label={t("search_placeholder")}
            value={query}
            onValueChange={setQuery}
            placeholder={t("search_placeholder")}
          />
          {!needle && <Breadcrumb items={crumbs} aria-label={t("path")} />}
          <div className="flex-1 min-h-[12rem] overflow-y-auto">{body}</div>
        </DialogPanel>
      </div>
    </ModalWindow>
  );
}
