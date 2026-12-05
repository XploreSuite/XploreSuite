"use client";

import { useLocale, useTranslations } from 'next-intl';
import { useSettingsStore } from '@/stores/settings-store';
import { SettingsSection, SettingItem, ToggleSwitch, Select } from './settings-section';
import { LanguageSettings } from './language-settings';
import { UnavailableNote } from './office-settings';
import { useTour } from '@/components/tour/tour-provider';
import { Button } from '@/components/ui/button';
import { PlayCircle } from '@/components/icons';
import { NUMBER_FORMATS, isNumberFormat, numberFormatSample, type NumberFormat } from '@/lib/number-format';
import { PAPER_SIZES, isPaperSize, resolvePaperSize } from '@/lib/paper-size';
import { useLocaleStore } from '@/stores/locale-store';

const NUMBER_FORMAT_KEY: Record<NumberFormat, string> = {
  auto: 'auto', 'en-IN': 'in', 'en-US': 'us', 'de-DE': 'de', 'fr-FR': 'fr', 'de-CH': 'ch',
};

/**
 * XploreSuite: the region half of Language & region. Number format is the suite's (file sizes in
 * Files and Mail, the quota: lib/number-format.ts). The currency is shown, disabled: the one app
 * that would use it is Sheets, and the editor takes no default currency from its host yet
 * (follow-up: an IbisOfficeOptions default the host passes from this setting).
 */
export function RegionSettings() {
  const t = useTranslations('xs_settings.region');
  const uiLocale = useLocale();
  const numberFormat = useSettingsStore((s) => s.numberFormat);
  const paperSize = useSettingsStore((s) => s.paperSize);
  // Auto names the size it resolves to (lib/paper-size.ts), as Number format shows a sample.
  const autoPaper = resolvePaperSize('auto', useLocaleStore((s) => s.locale));
  const updateSetting = useSettingsStore((s) => s.updateSetting);
  return (
    <SettingsSection id="region" title={t('title')} description={t('description')}>
      <SettingItem label={t('number_format.label')} description={t('number_format.description')}>
        <Select
          value={numberFormat}
          onChange={(value) => { if (isNumberFormat(value)) updateSetting('numberFormat', value); }}
          options={NUMBER_FORMATS.map((format) => ({
            value: format,
            label: `${t(`number_format.${NUMBER_FORMAT_KEY[format]}`)} (${numberFormatSample(format, uiLocale)})`,
          }))}
        />
      </SettingItem>
      <SettingItem label={t('paper_size.label')} description={t('paper_size.description')}>
        <Select
          value={paperSize}
          onChange={(value) => { if (isPaperSize(value)) updateSetting('paperSize', value); }}
          options={PAPER_SIZES.map((size) => ({
            value: size,
            label: size === 'auto' ? `${t('paper_size.auto')} (${t(`paper_size.${autoPaper}`)})` : t(`paper_size.${size}`),
          }))}
        />
      </SettingItem>
      <SettingItem label={t('currency.label')} description={t('currency.description')}>
        <Select
          value="INR"
          onChange={() => {}}
          disabled
          options={[{ value: 'INR', label: t('currency.inr') }]}
        />
      </SettingItem>
      <UnavailableNote>{t('currency.unavailable')}</UnavailableNote>
    </SettingsSection>
  );
}

/**
 * The getting-started tour: restart it, and whether a new device shows it. On the About page since
 * the suite's one Settings (it was on General).
 */
export function TourSettings() {
  const tTour = useTranslations('tour');
  const { showOnboardingOnNewDevices, updateSetting } = useSettingsStore();
  const { startTour, resetTourCompletion } = useTour();
  return (
    <SettingsSection id="tour" title={tTour('settings_section')}>
      <SettingItem label={tTour('restart_title')} description={tTour('restart_desc')}>
        <Button
          variant="secondary"
          size="sm"
          onClick={() => { resetTourCompletion(); startTour(); }}
        >
          <PlayCircle className="xs-ic" data-size="sm" />
          {tTour('restart_button')}
        </Button>
      </SettingItem>

      <SettingItem label={tTour('show_on_new_devices_title')} description={tTour('show_on_new_devices_desc')} advanced>
        <ToggleSwitch
          checked={showOnboardingOnNewDevices}
          onChange={(checked) => updateSetting('showOnboardingOnNewDevices', checked)}
        />
      </SettingItem>
    </SettingsSection>
  );
}

/**
 * Language & region (page id `general`, address /settings/language): the language, dates, times,
 * the time zone, the first day of the week, and the region's number format and currency.
 * XploreSuite global Settings (2026-12): the mail and calendar links moved to Mail > Composing and
 * the tour to About. Settings reorg 2026-11-05: the app lock went to Privacy & security, the
 * desktop app's rows to Desktop app, its updates to About & updates and the developer tools to
 * Troubleshooting.
 */
export function GeneralSettings() {
  return (
    <>
      <LanguageSettings />
      <RegionSettings />
    </>
  );
}
