"use client";
// SPDX-License-Identifier: AGPL-3.0-only
//
// XploreSuite: Settings > Docs, Sheets & Slides.
//
// The editor (office/, embedded by components/xploresuite/office) keeps its settings in memory
// while a host embeds it (office/crates/ibis-office-base/src/settings.rs `use_memory_only`) and
// its host options (office/www/office-host.ts IbisOfficeOptions) have no default font or unit yet.
// So the defaults are shown here, disabled, with one line saying why, instead of controls that
// would store something no editor reads. Follow-up: an `IbisOfficeOptions.defaults` { font, units }
// the host passes from these settings, read by the editor for new documents.
import { useTranslations } from "next-intl";
import { Info } from "@/components/icons";
import { Button } from "@/components/ui/button";
import { SettingsSection, SettingItem, Select } from "./settings-section";

/** The one line under a setting this server or editor cannot keep yet. */
export function UnavailableNote({ children }: { children: React.ReactNode }) {
  return (
    <p className="xs-set-unavailable" data-testid="settings-unavailable">
      <Info className="xs-ic" data-size="sm" aria-hidden="true" />
      <span>{children}</span>
    </p>
  );
}

export function OfficeSettings() {
  const t = useTranslations("xs_settings.office");
  return (
    <>
      <SettingsSection id="defaults" title={t("defaults_title")} description={t("defaults_description")}>
        <SettingItem label={t("font.label")} description={t("font.description")}>
          <Select
            value="theme"
            onChange={() => {}}
            disabled
            options={[{ value: "theme", label: t("font.editor_default") }]}
          />
        </SettingItem>
        <SettingItem label={t("units.label")} description={t("units.description")}>
          <Select
            value="cm"
            onChange={() => {}}
            disabled
            options={[
              { value: "cm", label: t("units.cm") },
              { value: "in", label: t("units.in") },
              { value: "pt", label: t("units.pt") },
            ]}
          />
        </SettingItem>
        <UnavailableNote>{t("unavailable")}</UnavailableNote>
      </SettingsSection>
      <SettingsSection id="look" title={t("look_title")} description={t("look_description")}>
        <SettingItem label={t("theme.label")} description={t("theme.description")}>
          <Button
            type="button"
            variant="secondary"
            size="sm"
            onClick={() => window.dispatchEvent(new CustomEvent("settings-tab-change", { detail: { tab: "appearance", section: "theme" } }))}
          >
            {t("theme.button")}
          </Button>
        </SettingItem>
      </SettingsSection>
    </>
  );
}
