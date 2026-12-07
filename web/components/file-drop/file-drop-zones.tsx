"use client";

import { forwardRef, type ComponentType, type ReactNode } from "react";
import { useTranslations } from "next-intl";
import { CalendarPlus, FolderInput, ImageIcon, MailOpen, Paperclip, SquarePen, Upload, UserPlus } from "@/components/icons";
import type { FileDropNote, FileDropZone, FileDropZoneId } from "@/lib/file-drop/zones";
import { FileDropTarget } from "@/components/ui/file-drop";
import { formatFileSize } from "@/lib/utils";

const ICONS: Record<FileDropZoneId, ComponentType<{ className?: string }>> = {
  "attach-here": Paperclip,
  "insert-inline": ImageIcon,
  "new-message": SquarePen,
  upload: Upload,
  calendar: CalendarPlus,
  contacts: UserPlus,
  "open-eml": MailOpen,
  "import-eml": FolderInput,
};

export function useZoneText() {
  const t = useTranslations("fileDrop");
  const tAll = useTranslations("ux_p2_pim_files");
  const label = (zone: FileDropZone): string => {
    switch (zone.id) {
      case "attach-here": return t("zone_attach_here");
      case "insert-inline": return t("zone_insert_inline");
      case "new-message": return t("zone_new_message");
      case "upload": return zone.folder ? t("zone_upload_folder", { folder: zone.folder }) : t("zone_upload_files");
      case "calendar": return zone.several ? tAll("zone_calendar_all") : t("zone_calendar");
      case "contacts": return zone.several ? tAll("zone_contacts_all") : t("zone_contacts");
      case "open-eml": return t("zone_open_eml");
      case "import-eml": return t("zone_import_eml", { folder: zone.folder ?? "" });
    }
  };
  const note = (value: FileDropNote | undefined): string | null => {
    if (!value) return null;
    switch (value.key) {
      case "note_limit_message": return t("note_limit_message", { size: formatFileSize(value.size) });
      case "note_limit_file": return t("note_limit_file", { size: formatFileSize(value.size) });
      case "note_kept_offline": return t("note_kept_offline");
      case "note_needs_connection": return t("note_needs_connection");
    }
  };
  return { label, note };
}

interface ZoneCardProps {
  zone: FileDropZone;
  label: string;
  note: string | null;
  active?: boolean;
  /** "button" in the dialog; a plain region during a drag, which nothing can focus. */
  as?: "button" | "div";
  onClick?: () => void;
  onKeyDown?: (event: React.KeyboardEvent<HTMLElement>) => void;
  children?: ReactNode;
}

/** One big choice: the same look as a drop target and as a button. */
export const ZoneCard = forwardRef<HTMLButtonElement & HTMLDivElement, ZoneCardProps>(function ZoneCard(
  { zone, label, note, active = false, as = "div", onClick, onKeyDown },
  ref,
) {
  const Icon = ICONS[zone.id];
  // The library drop zone (.xs-filedrop): dashed card, the selection fill while files are over it.
  const content = (
    <>
      <Icon className="xs-ic" aria-hidden="true" />
      <strong>{label}</strong>
      {note && <span className="xs-filedrop-hint">{note}</span>}
    </>
  );
  if (as === "button") {
    return (
      <FileDropTarget
        ref={ref}
        as="button"
        className="select-none"
        disabled={zone.disabled}
        data-drop-zone={zone.id}
        onClick={zone.disabled ? undefined : onClick}
        onKeyDown={onKeyDown}
      >
        {content}
      </FileDropTarget>
    );
  }
  return (
    <FileDropTarget
      ref={ref}
      className="select-none"
      dragging={active}
      disabled={zone.disabled}
      data-drop-zone={zone.id}
      data-active={active || undefined}
      role="group"
      aria-label={note ? `${label}. ${note}` : label}
    >
      {content}
    </FileDropTarget>
  );
});

/** Two zones side by side, three in a row, four as two by two (a row on a wide window). */
export function zoneGridClass(count: number): string {
  if (count <= 1) return "grid-cols-1 max-w-md";
  if (count === 2) return "grid-cols-1 sm:grid-cols-2 max-w-3xl";
  if (count === 3) return "grid-cols-1 sm:grid-cols-3 max-w-5xl";
  return "grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 max-w-6xl";
}
