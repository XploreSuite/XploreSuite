"use client";

import { useTranslations } from "next-intl";
import { Lock } from "@/components/icons";
import { Text } from "@/components/ui/text";
import { cn } from "@/lib/utils";

/**
 * "Set by your organisation", shown in place of the explanation-free
 * disabled control wherever an admin locked something: next to a
 * SettingItem's label, and in editors that aren't one (signature, templates,
 * sharing, tags).
 */
export function OrgLockedNote({ className }: { className?: string }) {
  const t = useTranslations("settings");
  return (
    <Text as="p" size="xs" tone="muted" className={cn("flex items-center gap-1", className)} data-org-locked="">
      <Lock className="xs-ic" data-size="xs" aria-hidden="true" />
      <span>{t("org_locked")}</span>
    </Text>
  );
}
