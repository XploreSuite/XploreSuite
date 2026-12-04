"use client";
// SPDX-License-Identifier: AGPL-3.0-only
//
// XploreSuite: Settings > Security in the shipped build. The static build has no server-side
// passthrough for the account's credentials (lib/stalwart/jmap-passthrough.ts), so the page the
// passthrough drives (account-security-settings.tsx) cannot run there. Stalwart's own account
// screens can: they are the console's account mode, a route of this same app
// (/<locale>/account/Account/<view>, admin/lib/adminBase.ts), signed in with the same session.
// Each row here opens the screen that changes it: password and two-step sign-in, passkeys, app
// passwords, API keys, and the apps and browsers signed in to the account.
import { useTranslations } from 'next-intl';
import { ChevronRight } from '@/components/icons';
import { Button } from '@/components/ui/button';
import { appPath } from '@/lib/deep-links';
import { SettingsSection, SettingItem } from './settings-section';

/** The account console's section, from the server's layout (schema "layouts": Account). */
const ACCOUNT_SECTION = 'Account';

export type AccountSecurityView = 'x:AccountPassword' | 'x:Passkey' | 'x:AppPassword' | 'x:ApiKey' | 'x:OAuthGrant';

/** The app path of an account screen (appPath adds the locale and the home mount). */
export function accountConsolePath(view: AccountSecurityView): string {
  return `/account/${ACCOUNT_SECTION}/${view}`;
}

export function AccountConsoleLink({ view, testId }: { view: AccountSecurityView; testId: string }) {
  const t = useTranslations('xs_settings.security');
  return (
    <Button asChild variant="secondary" size="sm">
      <a href={appPath(accountConsolePath(view))} data-testid={testId}>
        {t('open')}
        <ChevronRight className="xs-ic" data-size="sm" aria-hidden="true" />
      </a>
    </Button>
  );
}

/** Passkeys and the signed-in apps, on either version of the page. */
export function PasskeysAndSessionsSection() {
  const t = useTranslations('xs_settings.security');
  return (
    <SettingsSection id="passkeys" title={t('title')} description={t('description')}>
      <SettingItem label={t('passkeys.label')} description={t('passkeys.description')}>
        <AccountConsoleLink view="x:Passkey" testId="settings-security-passkeys" />
      </SettingItem>
      <SettingItem label={t('sessions.label')} description={t('sessions.description')}>
        <AccountConsoleLink view="x:OAuthGrant" testId="settings-security-sessions" />
      </SettingItem>
    </SettingsSection>
  );
}

/** The Security page where the credentials are managed in the account screens. */
export function AccountSecurityLinks() {
  const t = useTranslations('settings.security');
  const tXs = useTranslations('xs_settings.security');
  return (
    <div className="xs-set-page-body">
      <SettingsSection id="signin" title={t('title')} description={t('description')}>
        <SettingItem label={t('password.title')} description={tXs('password_description')}>
          <AccountConsoleLink view="x:AccountPassword" testId="settings-security-password" />
        </SettingItem>
        <SettingItem label={t('totp.label')} description={t('totp.description')}>
          <AccountConsoleLink view="x:AccountPassword" testId="settings-security-totp" />
        </SettingItem>
        <SettingItem label={t('app_passwords.title')} description={t('app_passwords.description')}>
          <AccountConsoleLink view="x:AppPassword" testId="settings-security-app-passwords" />
        </SettingItem>
        <SettingItem label={t('api_keys.title')} description={t('api_keys.description')}>
          <AccountConsoleLink view="x:ApiKey" testId="settings-security-api-keys" />
        </SettingItem>
      </SettingsSection>
      <PasskeysAndSessionsSection />
    </div>
  );
}
