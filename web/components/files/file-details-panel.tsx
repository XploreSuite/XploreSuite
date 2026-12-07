"use client";

import { useMemo } from "react";
import { useTranslations } from "next-intl";
import { X, Download, Share2, Star, StarOff, FolderOpen, Eye, SquarePen, Files } from "@/components/icons";
import { Button } from "@/components/ui/button";
import { IconButton } from "@/components/ui/icon-button";
import { KeyValueList, type KeyValueItem } from "@/components/ui/key-value";
import { Text } from "@/components/ui/text";
import { cn } from "@/lib/utils";
import type { FileResource } from "@/stores/file-store";
import type { FileResourceView } from "@/lib/plugin-types";
import { PluginSlot } from "@/components/plugins/plugin-slot";
import {
  FileSize, ResourceIcon, Thumbnail, canShowThumbnail, formatFullDate, type IconOptions,
} from "@/components/files/file-item-parts";

interface FileDetailsPanelProps {
  /** The one selected item, or null. */
  resource: FileResource | null;
  /** Everything selected, when more than one item is. */
  selection: FileResource[];
  /** The folder on screen, summarised when nothing is selected. */
  folderName: string;
  folderItems: FileResource[];
  path: string;
  isStarred: boolean;
  canShare: boolean;
  canPreview: boolean;
  canEdit: boolean;
  iconOptions: IconOptions;
  getImageUrl: (name: string) => Promise<string>;
  onClose: () => void;
  onOpen: () => void;
  onEdit: () => void;
  /** Left out when a device policy turned downloads off. */
  onDownload?: () => void;
  onShare: () => void;
  onToggleStar: () => void;
  className?: string;
  /** The one selected item as plugins see it (file-preview-section). */
  pluginFile?: FileResourceView | null;
}

function kindOf(resource: FileResource, t: (key: string, values?: Record<string, string>) => string): string {
  if (resource.isDirectory) return t("folder");
  if (resource.isSymlink) return t("symlink");
  const dot = resource.name.lastIndexOf(".");
  const ext = dot > 0 ? resource.name.slice(dot + 1).toUpperCase() : "";
  return ext ? t("file_kind", { ext }) : (resource.contentType || t("file"));
}

function totalSize(items: FileResource[]): number {
  return items.reduce((sum, r) => sum + (r.isDirectory || r.isSymlink ? 0 : r.contentLength), 0);
}

export function FileDetailsPanel({
  resource, selection, folderName, folderItems, path, isStarred, canShare, canPreview, canEdit,
  iconOptions, getImageUrl, onClose, onOpen, onEdit, onDownload, onShare, onToggleStar, className, pluginFile,
}: FileDetailsPanelProps) {
  const t = useTranslations("files");
  const tMenu = useTranslations("menuAudit");
  const pluginProps = useMemo(() => (pluginFile ? { file: pluginFile } : null), [pluginFile]);

  const header = (
    // h-14 like the other side panels' headers (the contact panel, the plugin panels).
    <div className="flex items-center justify-between px-4 h-14 box-content border-b flex-shrink-0" data-details-header="">
      <Text as="h2" size="md" weight="semibold">{t("details")}</Text>
      <IconButton label={t("close_details")} size="icon-sm" tone="muted" className="-me-1.5" onClick={onClose}>
        <X />
      </IconButton>
    </div>
  );

  const shell = (body: React.ReactNode) => (
    <aside aria-label={t("details")} data-edge="start" className={cn("xs-pane flex flex-col", className)}>
      {header}
      <div className="flex-1 overflow-y-auto">{body}</div>
    </aside>
  );

  if (!resource) {
    const items = selection.length > 1 ? selection : folderItems;
    const folders = items.filter((r) => r.isDirectory).length;
    const files = items.length - folders;
    return shell(
      <div className="p-4 space-y-5">
        <div data-surface="surface2" data-raised="card" className="xs-pane aspect-[4/3] flex items-center justify-center">
          {selection.length > 1
            ? <Files className="xs-ic" data-tone="muted" style={BIG_ICON} aria-hidden="true" />
            : <FolderOpen className="xs-ic" data-tone="primary" style={BIG_ICON} aria-hidden="true" />}
        </div>
        <div>
          <Text as="p" size="md" weight="medium" className="break-words">
            {selection.length > 1 ? t("selected_count", { count: selection.length }) : folderName}
          </Text>
          <Text as="p" size="md" tone="muted">{t("folder_summary", { folders, files })}</Text>
        </div>
        <KeyValueList
          layout="stacked"
          items={[
            { label: t("size"), value: <FileSize bytes={totalSize(items)} /> },
            ...(selection.length <= 1 ? [pathItem(t("path"), path)] : []),
          ]}
        />
        {selection.length <= 1 && (
          <Text as="p" size="xs" tone="muted">{t("details_hint")}</Text>
        )}
      </div>,
    );
  }

  const sharedWith = resource.shareWith ? Object.keys(resource.shareWith).length : 0;
  const sharing = resource.isShared
    ? (resource.ownerName ? t("shared_by", { name: resource.ownerName }) : t("shared_with_me"))
    : sharedWith > 0 ? t("shared_with_count", { count: sharedWith }) : t("only_you");
  const bigIcon = <ResourceIcon resource={resource} size="xl" options={{ showIcons: true, coloredIcons: iconOptions.coloredIcons }} />;

  return shell(
    <div className="p-4 space-y-5">
      <div data-surface="surface2" data-raised="card" className="xs-pane aspect-[4/3] flex items-center justify-center overflow-hidden">
        {canShowThumbnail(resource, iconOptions) ? (
          <Thumbnail
            resource={resource}
            getImageUrl={getImageUrl}
            wrapperClassName="w-full h-full"
            className="w-full h-full object-contain"
            fallback={bigIcon}
          />
        ) : bigIcon}
      </div>
      <div>
        <Text as="p" size="md" weight="medium" className="break-words">{resource.name}</Text>
        <Text as="p" size="md" tone="muted">{kindOf(resource, t)}</Text>
      </div>
      <div className="flex flex-wrap gap-2">
        {resource.isDirectory ? (
          <Button size="sm" variant="outline" onClick={onOpen} leadingIcon={<FolderOpen className="xs-ic" aria-hidden="true" />}>
            {t("open")}
          </Button>
        ) : canEdit ? (
          <Button size="sm" variant="outline" onClick={onEdit} leadingIcon={<SquarePen className="xs-ic" aria-hidden="true" />}>
            {t("office_edit")}
          </Button>
        ) : canPreview ? (
          <Button size="sm" variant="outline" onClick={onOpen} leadingIcon={<Eye className="xs-ic" aria-hidden="true" />}>
            {t("preview")}
          </Button>
        ) : null}
        {!resource.isDirectory && !resource.isSymlink && onDownload && (
          <Button size="sm" variant="outline" onClick={onDownload} leadingIcon={<Download className="xs-ic" aria-hidden="true" />}>
            {t("download")}
          </Button>
        )}
        {canShare && (
          <Button size="sm" variant="outline" onClick={onShare} leadingIcon={<Share2 className="xs-ic" aria-hidden="true" />}>
            {tMenu("files_share_button")}
          </Button>
        )}
        {resource.isDirectory && !resource.isShared && (
          <Button
            size="sm"
            variant="outline"
            onClick={onToggleStar}
            leadingIcon={isStarred ? <StarOff className="xs-ic" aria-hidden="true" /> : <Star className="xs-ic" aria-hidden="true" />}
          >
            {isStarred ? t("unstar") : t("star")}
          </Button>
        )}
      </div>
      <KeyValueList
        layout="stacked"
        items={[
          { label: t("type"), value: resource.isDirectory || resource.isSymlink ? kindOf(resource, t) : (resource.contentType || kindOf(resource, t)) },
          ...(!resource.isDirectory && !resource.isSymlink ? [{ label: t("size"), value: <FileSize bytes={resource.contentLength} /> }] : []),
          ...(resource.lastModified ? [{ label: t("modified"), value: formatFullDate(resource.lastModified) }] : []),
          { label: t("sharing"), value: sharing },
          pathItem(t("path"), path),
        ]}
      />
      {pluginProps && <PluginSlot name="file-preview-section" className="w-full" extraProps={pluginProps} />}
    </div>,
  );
}

/** The 56px icon in the preview box. */
const BIG_ICON = { width: 56, height: 56 } as const;

/** A path, in the monospace face (the list's value cell wraps anywhere). */
function pathItem(label: string, path: string): KeyValueItem {
  return { label, value: <Text size="xs" mono>{path}</Text> };
}
