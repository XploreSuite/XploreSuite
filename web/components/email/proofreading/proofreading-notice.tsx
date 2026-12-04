"use client";

// Once per checker plugin: what proofreading sends and where. Shown above
// the text the first time checking is on in a composer, also when the
// organisation turned it on (then worded as their choice). OK hides it for
// good on every device (the setting is synced). The admin can write their
// own text per language (Organisation > Proofreading); a language without
// one gets the built-in text.

import { Banner } from "@/components/ui/banner";
import { Button } from "@/components/ui/button";
import { useId } from "react";
import { useLocale, useTranslations } from "next-intl";
import { SpellCheck } from "@/components/icons";
import { useSettingsStore } from "@/stores/settings-store";
import { usePolicyStore } from "@/stores/policy-store";
import { localeText } from "@/lib/org-announcement";
import type { ProofreaderStatus } from "@/lib/proofreading/composer-proofreader";

/** The admin's notice in the user's language, or undefined for the built-in text. */
export function useAdminProofreadingNotice(): string | undefined {
  const locale = useLocale();
  return usePolicyStore((s) => localeText(s.policy.organisation?.proofreading?.notice, locale));
}

export function ProofreadingNotice({ status }: { status: ProofreaderStatus }) {
  const t = useTranslations("proofreading");
  const textId = useId();
  const seen = useSettingsStore((s) => s.proofreadingNoticeSeen);
  const updateSetting = useSettingsStore((s) => s.updateSetting);
  const adminText = useAdminProofreadingNotice();
  if (!status.on) return null;
  const unseen = status.activePlugins.filter((p) => !seen[p.pluginId]);
  if (!unseen.length) return null;
  const names = new Intl.ListFormat(undefined, { type: "conjunction" }).format(status.activePlugins.map((p) => p.label));
  return (
    <Banner
      variant="neutral"
      role="note"
      data-testid="proofreading-notice"
      className="mx-4 my-2"
      icon={<SpellCheck className="xs-ic" aria-hidden="true" />}
      actions={
        <Button
          type="button"
          variant="quiet"
          size="sm"
          aria-describedby={textId}
          onClick={() => updateSetting("proofreadingNoticeSeen", { ...seen, ...Object.fromEntries(unseen.map((p) => [p.pluginId, true])) })}
        >
          {t("notice.ok")}
        </Button>
      }
    >
      <p id={textId} dir={adminText ? "auto" : undefined} className="min-w-0 whitespace-pre-line break-words">
        {adminText ?? t(status.forced ? "notice.forced" : "notice.on", { checkers: names })}
      </p>
    </Banner>
  );
}
