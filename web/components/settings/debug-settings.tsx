"use client";

import { useTranslations } from 'next-intl';
import { useSettingsStore, ALL_DEBUG_CATEGORIES } from '@/stores/settings-store';
import { SettingsSection, SettingItem, ToggleSwitch } from './settings-section';
import { usePolicyStore } from '@/stores/policy-store';
import { Text } from '@/components/ui/text';

/**
 * Debugging, on the Troubleshooting page: detailed logging where the admin
 * allows it. Advanced, like the whole page.
 */
export function DebugSettings() {
  const t = useTranslations('settings.advanced');
  const { debugMode, debugCategories, updateSetting } = useSettingsStore();
  const { isSettingLocked, isSettingHidden, isFeatureEnabled } = usePolicyStore();
  // Nothing to show when the admin keeps debug logging off.
  if (isSettingHidden('debugMode') || !isFeatureEnabled('debugModeEnabled')) return null;

  return (
    <SettingsSection id="debug" advanced title={t('debug_mode.label')} description={t('debug_mode.description')}>
      <SettingItem label={t('debug_mode.toggle')} description={t('debug_mode.description')} locked={isSettingLocked('debugMode')}>
        <ToggleSwitch checked={debugMode} onChange={(checked) => updateSetting('debugMode', checked)} />
      </SettingItem>

      {debugMode && (
        <>
          <Text as="p" size="xs" tone="muted">{t('debug_categories.description')}</Text>
          {ALL_DEBUG_CATEGORIES.map((cat) => (
            <SettingItem
              key={cat.id}
              nested
              label={t(`debug_categories.${cat.labelKey}`)}
              description={t(`debug_categories.${cat.labelKey}_description`)}
            >
              <ToggleSwitch
                checked={debugCategories?.[cat.id] !== false}
                onChange={(checked) => {
                  updateSetting('debugCategories', {
                    ...debugCategories,
                    [cat.id]: checked,
                  });
                }}
              />
            </SettingItem>
          ))}
        </>
      )}
    </SettingsSection>
  );
}
