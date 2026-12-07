"use client";

import { TourSettings } from './general-settings';
import { useState, useRef, useEffect } from 'react';
import { useTranslations } from 'next-intl';
import { useSettingsStore } from '@/stores/settings-store';
import { useConfig } from '@/hooks/use-config';
import { SettingsSection, SettingItem, ToggleSwitch } from './settings-section';
import { Button } from '@/components/ui/button';
import { BarButton } from '@/components/ui/app-surface';
import { Badge } from '@/components/ui/badge';
import { Text } from '@/components/ui/text';
import { usePolicyStore } from '@/stores/policy-store';
import { useUpdateStore } from '@/stores/update-store';
import { ExternalLink } from '@/components/icons';
import { getPathPrefix, withBasePath } from '@/lib/browser-navigation';
import { clearCachedData } from '@/lib/clear-cached-data';
import { SpamSiegeGame } from './spam-siege-game';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { toast } from '@/stores/toast-store';
import { DebugSettings } from './debug-settings';
import { MailBackupSettings } from '@/components/mail-transfer/mail-backup-settings';
import { productName } from '@/lib/product-name';
import { XsAbout } from '@/components/xploresuite/xs-about'; // XploreSuite
import { XS_VERSION } from '@/components/xploresuite/xs-brand.generated';
import { ReleaseStageBadge } from '@/components/xploresuite/release-stage-badge';

const GIT_COMMIT = process.env.NEXT_PUBLIC_GIT_COMMIT || "unknown";
const UPSTREAM_SOURCE_URL = "https://github.com/bulwarkmail/webmail";

function VersionUpdateTag() {
  const status = useUpdateStore((s) => s.status);
  const startPolling = useUpdateStore((s) => s.startPolling);

  useEffect(() => {
    startPolling();
  }, [startPolling]);

  if (!status?.updateAvailable) return null;
  if (status.severity === 'unknown' || status.severity === 'none') return null;

  const important = status.severity === 'security' || status.severity === 'deprecated';
  const label =
    status.severity === 'security' ? 'security'
    : status.severity === 'deprecated' ? 'deprecated'
    : status.latest ?? 'update';

  return (
    <Badge variant={important ? 'destructive' : 'warning'} className="ms-2 align-middle">
      {important ? label : `update: ${label}`}
    </Badge>
  );
}

/**
 * The About card, on Settings > About and at the foot of the admin's list: logo, version with the
 * update tag, and the source link. A modified build must offer its own
 * source (AGPL-3.0 §13), so a configured URL replaces the upstream link.
 * Three clicks on the logo open Spam Siege, as before.
 */
export function AboutFooter() {
  const t = useTranslations('settings.advanced');
  const { sourceCodeUrl, appName, appLogoLightUrl, appLogoDarkUrl } = useConfig();
  // A branded deployment (APP_NAME / APP_LOGO_*) shows its own name and logo
  // here; without them the card keeps the Bulwark mark and title. (#1160)
  const branded = appName && appName !== 'Webmail';
  const logoLight = withBasePath(appLogoLightUrl || appLogoDarkUrl) || `${getPathPrefix()}/branding/xploresuite/mark.svg`;
  const logoDark = withBasePath(appLogoDarkUrl || appLogoLightUrl) || `${getPathPrefix()}/branding/xploresuite/mark-dark.svg`;
  const [showGame, setShowGame] = useState(false);
  const logoClickCount = useRef(0);
  const logoClickTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const handleLogoClick = () => {
    logoClickCount.current++;
    if (logoClickTimer.current) clearTimeout(logoClickTimer.current);
    if (logoClickCount.current >= 3) {
      logoClickCount.current = 0;
      setShowGame(true);
    } else {
      logoClickTimer.current = setTimeout(() => { logoClickCount.current = 0; }, 2000);
    }
  };

  return (
    <div data-testid="settings-about" className="px-1 py-1">
      {showGame && <SpamSiegeGame onClose={() => setShowGame(false)} />}
      <div className="flex items-center gap-3">
        {/* Named by what it shows (app name and version), with the focus
            ring every other stop in the sidebar has. */}
        <BarButton onClick={handleLogoClick}>
          <img
            src={logoLight}
            alt={branded ? appName : 'XploreSuite Mail'}
            className="w-7 h-7 shrink-0 object-contain dark:hidden"
          />
          <img
            src={logoDark}
            alt={branded ? appName : 'XploreSuite Mail'}
            className="w-7 h-7 shrink-0 object-contain hidden dark:block"
          />
          <div className="min-w-0">
            <Text as="p" size="xs" weight="medium" tone="default" truncate>{branded ? appName : t('about.title')}</Text>
            <Text as="p" size="xs" tone="muted" truncate>
              v{XS_VERSION} <span>({GIT_COMMIT})</span>
              <ReleaseStageBadge className="ms-1.5 align-middle" />
              <VersionUpdateTag />
            </Text>
          </div>
        </BarButton>
        <a
          href={sourceCodeUrl || UPSTREAM_SOURCE_URL}
          target="_blank"
          rel="noopener noreferrer"
          className="shrink-0 inline-flex items-center gap-1"
        >
          <Text size="xs" tone="muted">{sourceCodeUrl ? t('about.source_code') : 'GitHub'}</Text> <ExternalLink className="xs-ic" data-size="xs" data-tone="muted" />
        </a>
      </div>
    </div>
  );
}

/**
 * Settings > About, the last entry of the page list: the About card with the
 * version and the source link. It was in the sidebar's footer, where it took
 * room from the page list on short screens.
 */
export function AboutSettings() {
  const t = useTranslations('uxs_structure.about');
  const appName = productName(useConfig().appName);
  return (
    <div className="space-y-8">
      <SettingsSection id="about" title={t('title', { appName })}>
        <div className="-mx-3">
          <XsAbout />{/* XploreSuite: was <AboutFooter /> */}
        </div>
      </SettingsSection>
      {/* XploreSuite: the getting-started tour (was on General). */}
      <TourSettings />
    </div>
  );
}

/**
 * The Backup & import page: keep settings (sync, export, import), bring mail
 * in and save it as files. Offline has a page of its own; fixing a stale
 * view, starting over and debug logging are on Troubleshooting (settings
 * reorg 2026-11-05).
 */
export function AboutDataSettings() {
  const t = useTranslations('settings.advanced');
  const tSettings = useTranslations('settings');
  const { settingsSyncDisabled, updateSetting, exportSettings, importSettings } =
    useSettingsStore();
  const { settingsSyncEnabled } = useConfig();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const { isFeatureEnabled } = usePolicyStore();
  const handleExport = () => {
    const settingsJson = exportSettings();
    const blob = new Blob([settingsJson], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `webmail-settings-${new Date().toISOString().split('T')[0]}.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const handleImport = () => {
    fileInputRef.current?.click();
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = (event) => {
      const json = event.target?.result as string;
      const success = importSettings(json);
      if (success) {
        toast.success(tSettings('import_success'));
      } else {
        toast.error(tSettings('import_error'));
      }
    };
    reader.readAsText(file);
    // The same file can be picked again after fixing it.
    e.target.value = '';
  };

  return (
    <div className="space-y-8">
      <SettingsSection id="backup" title={t('sections.backup')} description={t('sections.backup_description')}>
        {settingsSyncEnabled && (
          <SettingItem label={t('settings_sync.label')} description={t('settings_sync.description')} term="sync">
            <ToggleSwitch checked={!settingsSyncDisabled} onChange={(checked) => updateSetting('settingsSyncDisabled', !checked)} />
          </SettingItem>
        )}

        {isFeatureEnabled('settingsExportEnabled') && (
        <SettingItem label={t('export_settings.label')} description={t('export_settings.description')}>
          <Button variant="outline" size="sm" onClick={handleExport}>
            {t('export_settings.button')}
          </Button>
        </SettingItem>
        )}

        {isFeatureEnabled('settingsExportEnabled') && (
        <SettingItem label={t('import_settings.label')} description={t('import_settings.description')}>
          <>
            <input
              ref={fileInputRef}
              type="file"
              accept="application/json,.json"
              onChange={handleFileChange}
              className="hidden"
            />
            <Button variant="outline" size="sm" onClick={handleImport}>
              {t('import_settings.button')}
            </Button>
          </>
        </SettingItem>
        )}
      </SettingsSection>

      <MailBackupSettings />
    </div>
  );
}

/**
 * Settings > Troubleshooting, listed only with "Show advanced settings" on
 * (settings reorg 2026-11-05): fix a stale view or start over, and debugging
 * (detailed logging). Every section is
 * advanced, so a search result or link shows its row alone with the switch
 * off. These were on Backup & reset and General.
 */
export function TroubleshootingSettings() {
  const t = useTranslations('settings.advanced');
  const { settingsSyncDisabled, resetToDefaults } = useSettingsStore();
  const { settingsSyncEnabled } = useConfig();
  const [showResetConfirm, setShowResetConfirm] = useState(false);
  const [showRefreshConfirm, setShowRefreshConfirm] = useState(false);
  const tP2 = useTranslations('uxp2_settings');
  // A reset keeps the sync choice, so the other devices change only when sync is on (settings-p2-18).
  const syncOn = settingsSyncEnabled && !settingsSyncDisabled;

  const handleReset = () => {
    resetToDefaults();
    toast.success(t('reset_settings.done'));
  };

  return (
    <div className="space-y-8">
      <SettingsSection id="fix" advanced title={t('sections.fix')} description={t('sections.fix_description')}>
        <SettingItem label={t('refresh_cache.label')} description={t('refresh_cache.description')} term="cache">
          <Button variant="outline" size="sm" onClick={() => setShowRefreshConfirm(true)}>
            {t('refresh_cache.button')}
          </Button>
        </SettingItem>

        <SettingItem label={t('reset_settings.label')} description={t('reset_settings.description')}>
          <Button variant="outline" size="sm" onClick={() => setShowResetConfirm(true)}>
            {t('reset_settings.button')}
          </Button>
        </SettingItem>
      </SettingsSection>

      <ConfirmDialog
        isOpen={showRefreshConfirm}
        onClose={() => setShowRefreshConfirm(false)}
        onConfirm={() => clearCachedData() /* reloads the page */}
        title={t('refresh_cache.confirm_title')}
        message={t('refresh_cache.description')}
        confirmText={t('refresh_cache.button')}
      />
      <ConfirmDialog
        isOpen={showResetConfirm}
        onClose={() => setShowResetConfirm(false)}
        onConfirm={handleReset}
        title={t('reset_settings.confirm_title')}
        message={`${tP2('reset.message')} ${syncOn ? tP2('reset.sync_on') : tP2('reset.sync_off')}`}
        confirmText={t('reset_settings.button')}
        variant="destructive"
      />

      <DebugSettings />
    </div>
  );
}
