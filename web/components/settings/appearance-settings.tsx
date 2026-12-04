"use client";

import { useTranslations } from 'next-intl';
import { useThemeStore } from '@/stores/theme-store';
import { useSettingsStore, type Density } from '@/stores/settings-store';
import { SettingsSection, SettingItem, RadioGroup } from './settings-section';
import { Button } from '@/components/ui/button';
import { ChevronRight } from '@/components/icons';
// XploreSuite: the five product themes (brand/brand.json), synced per user; the library ThemePicker.
import { ThemePicker } from '@/components/ui/theme-picker';
import { XS_THEMES } from '@/components/ui/theme/themes.generated';
import { useXsThemeStore } from '@/stores/xs-theme-store';
import { useStalwartAdmin } from '@/hooks/use-stalwart-admin';
import { getPathPrefix } from '@/lib/browser-navigation';
import { LayoutSection, SidebarSection, ExperimentalSection } from './layout-settings';
import { PrintingSection } from './printing-settings';
import { usePolicyStore } from '@/stores/policy-store';
import { useConfig } from '@/hooks/use-config';
import { productName } from '@/lib/product-name';

/**
 * A few list rows drawn at the chosen density (settings.css .xs-set-density): row height, gap,
 * avatars and the preview line as the message list draws them.
 */
const DENSITY_PREVIEW: Record<Density, { showAvatar: boolean; showPreview: boolean }> = {
  'extra-compact': { showAvatar: false, showPreview: false },
  compact: { showAvatar: true, showPreview: false },
  regular: { showAvatar: true, showPreview: true },
  'regular-no-avatars': { showAvatar: false, showPreview: true },
  comfortable: { showAvatar: true, showPreview: true },
};

function DensityPreview({ density }: { density: Density }) {
  const cfg = DENSITY_PREVIEW[density];
  // The list leaves the preview line out when Show preview is off, so the
  // sample does too.
  const showPreview = useSettingsStore((state) => state.showPreview) && cfg.showPreview;
  const rows = [
    { unread: true,  sender: 'Alice Johnson',  subject: 'Project update - Q1 roadmap', preview: 'Here are the latest numbers from…' },
    { unread: false, sender: 'Bob Smith',       subject: 'Re: Meeting notes',           preview: 'Thanks, will review and get back...' },
    { unread: true,  sender: 'Carol Lee',       subject: 'Invoice #4092',               preview: 'Please find attached the invoice…' },
  ];

  return (
    <div className="xs-set-density" data-density={density} aria-hidden="true">
      {rows.map((row, i) => (
        <div key={i} className="xs-set-density-row" data-unread={row.unread ? '' : undefined}>
          {cfg.showAvatar && <span className="xs-set-density-avatar" />}
          <div className="xs-set-density-text">
            <div className="xs-set-density-line">
              <span className="xs-set-density-sender">{row.sender}</span>
              <span className="xs-set-density-time">12:00</span>
            </div>
            <div className="xs-set-density-subject">{row.subject}</div>
            {showPreview && <div className="xs-set-density-preview">{row.preview}</div>}
          </div>
        </div>
      ))}
    </div>
  );
}

/**
 * The Appearance page of the suite's one Settings: the theme (five themes with live previews) and
 * Light / Dark / System, list density, reduced motion, then layout, sidebar, how several accounts
 * show together, printing and the experimental Pro interface.
 *
 * XploreSuite: one theme preference for the whole suite. The theme is stores/xs-theme-store (the
 * organisation default and lock, synced to the account); the light/dark preference is
 * stores/theme-store -> lib/xploresuite/color-mode, the same 'xs-theme' key the shared bar's toggle
 * writes, so both always show the same mode and every open app (an office document in another tab,
 * the console) follows at once through the theme runtime's 'xs-themechange' and storage events.
 */
export function AppearanceSettings() {
  const t = useTranslations('settings.appearance');
  const tWords = useTranslations('ux_p3_words');
  const tXs = useTranslations('xs_appearance');
  const tSet = useTranslations('xs_settings.appearance');
  const appName = productName(useConfig().appName);
  const { theme, setTheme } = useThemeStore();
  const { density, updateSetting } = useSettingsStore();
  const reduceMotion = useSettingsStore((s) => s.reduceMotion);
  const pauseAnimatedImages = useSettingsStore((s) => s.pauseAnimatedImages);
  const tA11y = useTranslations('settings.accessibility');
  const { isSettingLocked, isSettingHidden, getColorModePolicy } = usePolicyStore();
  const { themeId, userThemeId, locked, org, chooseTheme, clearChoice } = useXsThemeStore();
  const orgThemeName = org.defaultTheme ? XS_THEMES.find((x) => x.id === org.defaultTheme)?.name : undefined;
  const isAdmin = useStalwartAdmin();

  return (
    <>
      {/* The product's name, not "your webmail" (desktop-p3-16). */}
      <SettingsSection id="theme" title={tSet('theme_title')} description={tWords('appearance_description', { appName })}>
        <SettingItem label={t('theme.label')} description={t('theme.description')} locked={getColorModePolicy().locked}>
          <RadioGroup
            value={theme}
            onChange={(value) => setTheme(value as 'light' | 'dark' | 'system')}
            options={[
              { value: 'light', label: t('theme.light') },
              { value: 'dark', label: t('theme.dark') },
              { value: 'system', label: t('theme.system') },
            ]}
          />
        </SettingItem>
        <div className="xs-set-row" data-wide="" data-search-label={tXs('picker_label')}>
          <ThemePicker
            data-testid="xs-theme-picker"
            hideMode
            value={themeId}
            onValueChange={(id) => { if (!locked) chooseTheme(id); }}
            locked={locked}
            lockedReason={tXs('locked_note', { theme: orgThemeName ?? '' })}
            labels={{ themes: tXs('picker_label') }}
          />
        </div>
        <div className="xs-set-row">
          <p className="xs-hint" aria-live="polite">{tXs('synced_hint')}</p>
          {!locked && userThemeId && org.defaultTheme && userThemeId !== org.defaultTheme && (
            <Button type="button" variant="link" size="sm" onClick={clearChoice}>
              {tXs('use_org_default', { theme: orgThemeName ?? '' })}
            </Button>
          )}
        </div>
        {isAdmin && (
          <SettingItem label={tSet('org_label')} description={tSet('org_description')}>
            <Button asChild variant="secondary" size="sm">
              <a href={`${getPathPrefix()}/admin`} data-testid="settings-org-appearance-link">{tSet('org_button')}</a>
            </Button>
          </SettingItem>
        )}
        {/* XploreSuite: one theme picker. Upstream's own Themes grid (ThemesSettings, themesEnabled)
            is not drawn here; the suite's five themes above replace it. */}
      </SettingsSection>

      <SettingsSection id="text" title={t('sections.text')}>
        {!isSettingHidden('density') && (
        <SettingItem label={t('list_density.label')} description={t('list_density.description')} locked={isSettingLocked('density')}>
          <RadioGroup
            value={density}
            onChange={(value) =>
              updateSetting('density', value as Density)
            }
            options={[
              { value: 'extra-compact', label: t('list_density.extra_compact') },
              { value: 'compact', label: t('list_density.compact') },
              { value: 'regular', label: t('list_density.regular') },
              { value: 'regular-no-avatars', label: t('list_density.regular_no_avatars') },
              { value: 'comfortable', label: t('list_density.comfortable') },
            ]}
          />
          <DensityPreview density={density} />
        </SettingItem>
        )}

        {/* Text size is in Settings > Accessibility. XploreSuite: motion is here (moved from
            Accessibility, MOVED_SECTIONS 'accessibility/motion'), each following the device by default. */}
        {(['reduceMotion', 'pauseAnimatedImages'] as const).map((key) => !isSettingHidden(key) && (
          <SettingItem
            key={key}
            label={tA11y(key === 'reduceMotion' ? 'reduce_motion.label' : 'pause_images.label')}
            description={tA11y(key === 'reduceMotion' ? 'reduce_motion.description' : 'pause_images.description')}
            locked={isSettingLocked(key)}
          >
            <RadioGroup
              value={key === 'reduceMotion' ? reduceMotion : pauseAnimatedImages}
              onChange={(value) => updateSetting(key, value as typeof reduceMotion)}
              options={[
                { value: 'system', label: tA11y('system') },
                { value: 'on', label: tA11y('on') },
                { value: 'off', label: tA11y('off') },
              ]}
            />
          </SettingItem>
        ))}
        <SettingItem label={t('accessibility_link.label')} description={t('accessibility_link.description')}>
          <Button
            variant="outline"
            size="sm"
            onClick={() => window.dispatchEvent(new CustomEvent('settings-tab-change', { detail: { tab: 'accessibility', section: 'text' } }))}
          >
            {t('accessibility_link.button')}
            <ChevronRight className="xs-ic" data-size="sm" />
          </Button>
        </SettingItem>
      </SettingsSection>

      <LayoutSection />
      <SidebarSection />

      <PrintingSection />

      <ExperimentalSection />
    </>
  );
}
