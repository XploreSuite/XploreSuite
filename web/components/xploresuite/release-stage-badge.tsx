// SPDX-License-Identifier: AGPL-3.0-only
"use client";

/**
 * XploreSuite: the "Alpha" / "Beta" / "RC" marker beside the product version (Settings > About, the
 * admin's About card). Derived from the version's pre-release part (brand/brand.json "version"), so
 * a stable version shows none.
 */

import { useTranslations } from "next-intl";
import { Badge } from "@/components/ui/badge";
import { XS_VERSION } from "@/components/xploresuite/xs-brand.generated";
import { releaseStage } from "@/lib/release-stage";

export function ReleaseStageBadge({ version = XS_VERSION, className }: { version?: string; className?: string }) {
  const t = useTranslations("settings.advanced.about.release_stage");
  const stage = releaseStage(version);
  if (!stage) return null;
  return (
    <Badge variant="warning" data-testid="release-stage-badge" data-stage={stage} title={t("hint")} className={className}>
      {t(stage)}
    </Badge>
  );
}
