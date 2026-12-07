"use client";

import { useTranslations } from "next-intl";
import { Download } from "@/components/icons";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Text } from "@/components/ui/text";
import { PreviewShell, type PreviewNeighbours } from "@/components/files/preview-shell";
import { FileSize, ResourceIcon } from "@/components/files/file-item-parts";
import { useCloseOnBack } from "@/hooks/use-close-on-back";
import type { FileResource } from "@/stores/file-store";

const ICON_OPTIONS = { showIcons: true, coloredIcons: true };

/**
 * A file the app can't show and no office editor opens (a spreadsheet with
 * no Collabora or ONLYOFFICE set up, a zip): its icon, name and size, with
 * Download (pim-16). It used to download at once, with no word. The header is
 * the preview's, with the folder's previous and next file; Download is in
 * the body only, once (pim-p2-18).
 */
export function FileNoPreview({ resource, onClose, onDownload, appAction, neighbours, officeUnavailable }: {
  resource: FileResource;
  onClose: () => void;
  /** Left out when a device policy turned downloads off. */
  onDownload?: () => void;
  /** What the app itself does with this kind of file: "Import into contacts…" (pim-p2-7). */
  appAction?: { label: string; onRun: () => void };
  neighbours?: PreviewNeighbours;
  /** An office document on a server without the office editor: say so instead of "no preview". */
  officeUnavailable?: boolean;
}) {
  const t = useTranslations("files");
  const tUx = useTranslations("ux_pim_files");
  useCloseOnBack({ onBack: onClose });
  return (
    <PreviewShell name={resource.name} onClose={onClose} neighbours={neighbours}>
      <div className="flex-1 min-h-0 flex items-center justify-center p-4">
        {/* The library card (surface, hairline, radius); it lays its children out in a column. */}
        <Card
          data-testid="file-no-preview"
          className="p-8 max-w-sm w-full items-center gap-3 text-center"
          onClick={(e) => e.stopPropagation()}
        >
          <ResourceIcon resource={resource} size="xl" options={ICON_OPTIONS} />
          <Text as="p" size="sm" weight="medium" className="break-all" dir="auto">{resource.name}</Text>
          <Text as="p" size="xs" tone="muted"><FileSize bytes={resource.contentLength} /></Text>
          <Text as="p" size="sm" tone="muted" data-testid={officeUnavailable ? "file-office-unavailable" : undefined}>
            {tUx(officeUnavailable ? "office_unavailable" : "no_preview")}
          </Text>
          <div className="flex flex-wrap justify-center gap-2 pt-1">
            {appAction && (
              <Button size="sm" onClick={appAction.onRun} data-testid="file-app-action">
                {appAction.label}
              </Button>
            )}
            {onDownload && (
              <Button size="sm" variant={appAction ? "outline" : "default"} onClick={onDownload} leadingIcon={<Download className="xs-ic" aria-hidden="true" />}>
                {t("download")}
              </Button>
            )}
          </div>
        </Card>
      </div>
    </PreviewShell>
  );
}
