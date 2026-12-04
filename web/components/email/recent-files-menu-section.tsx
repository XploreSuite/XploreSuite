"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { menuLevelItems } from "@/components/ui/context-menu";
import { MenuPanelItem, MenuPanelSeparator } from "@/components/ui/dropdown-menu";
import { Text } from "@/components/ui/text";
import { attachmentIcon } from "@/components/email/attachment-chips";
import { listRecentFiles, recentWhen, shortFolder } from "@/lib/desktop/recent-files";
import type { DesktopRecentFile } from "@/lib/desktop/types";
import { cn, formatFileSize } from "@/lib/utils";

/** Only an icon the shell made: a PNG as a data: URL. */
const ICON_URL = /^data:image\/png;base64,[A-Za-z0-9+/=]+$/;

/**
 * The top of the composer's Attach menu in the desktop app: the files the OS says were
 * used last, as Outlook lists them. Mounted when the menu opens, from that click, which is
 * what the shell asks for. Until the list is there, and when it's empty, it takes no room.
 * It stays an HTML menu (data-native-menu): a native one can't show the icons and folders.
 */
export function RecentFilesMenuSection({ onPick, maxBytes = 0 }: {
  onPick: (file: DesktopRecentFile) => void;
  /** Larger files are listed greyed out, "Too large" in place of the date (compose-p3-18). 0: no limit known. */
  maxBytes?: number;
}) {
  const t = useTranslations("desktopAttachRecent");
  const tLimit = useTranslations("composeRecentLimit");
  const locale = useLocale();
  const [files, setFiles] = useState<DesktopRecentFile[] | null>(null);
  // One request per opening, also when a strict-mode remount runs the effect twice.
  const request = useRef<Promise<DesktopRecentFile[]> | null>(null);
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let cancelled = false;
    request.current ??= listRecentFiles();
    void request.current.then((list) => {
      if (!cancelled) setFiles(list);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  // The menu put the focus on its first entry before the list came. If it's still
  // there, the first file takes it: the list is what comes first.
  useLayoutEffect(() => {
    const root = rootRef.current;
    const menu = root?.closest<HTMLElement>('[role="menu"]');
    if (!root || !menu || !files?.length) return;
    const active = document.activeElement;
    const others = menuLevelItems(menu).filter((item) => !root.contains(item));
    if (active && active === others[0]) root.querySelector<HTMLElement>('[role="menuitem"]')?.focus({ preventScroll: true });
  }, [files]);

  const now = Date.now();
  return (
    <div ref={rootRef} data-native-menu="html" data-testid="composer-recent-files" hidden={!files?.length}>
      {files && files.length > 0 && (
        <>
          <div role="presentation" className="xs-menu-label">
            {t("heading")}
          </div>
          {files.map((file) => {
            const Fallback = attachmentIcon(null, file.name).icon;
            // Picking it only said "larger than the server allows" afterwards.
            const tooLarge = maxBytes > 0 && typeof file.size === "number" && file.size > maxBytes;
            return (
              <MenuPanelItem
                key={file.id}
                title={tooLarge ? `${file.path}\n${tLimit("too_large_hint", { max: formatFileSize(maxBytes) })}` : file.path}
                aria-disabled={tooLarge || undefined}
                onClick={() => { if (!tooLarge) onPick(file); }}
                data-testid="composer-recent-file"
                // As wide as the menu and never wider: the row was 24rem in a menu of at
                // most 22rem, so the dates were cut and the menu scrolled sideways (compose-p3-5).
                className={cn("pointer-coarse:min-h-11 w-full min-w-[min(20rem,calc(100vw-3rem))]", tooLarge && "cursor-default opacity-60")}
                icon={file.icon && ICON_URL.test(file.icon) ? (
                  <img src={file.icon} alt="" aria-hidden="true" draggable={false} className="h-4 w-4 shrink-0" />
                ) : (
                  <Fallback className="xs-ic" data-tone="muted" aria-hidden="true" />
                )}
                hint={<span className="block truncate">{shortFolder(file.folder)}</span>}
              >
                <span className="flex min-w-0 items-baseline gap-2.5">
                  <span className="min-w-0 flex-1 truncate">{file.name}</span>
                  <Text size="xs" tone="muted" className="shrink-0 whitespace-nowrap" data-testid="composer-recent-file-when">{tooLarge ? tLimit("too_large") : recentWhen(file.usedAt, now, locale)}</Text>
                </span>
              </MenuPanelItem>
            );
          })}
          <MenuPanelSeparator />
        </>
      )}
    </div>
  );
}
