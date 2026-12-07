'use client';

import { useState, useEffect, useId, type ComponentType, type ReactNode, type SVGProps } from 'react';
import { useTranslations } from 'next-intl';
import QRCode from 'qrcode';
import * as OTPAuth from 'otpauth';
import { Shield, Key, Smartphone, Lock, Trash2, Plus, Copy, Check, Terminal, ChevronDown, ChevronUp, Unlock } from '@/components/icons';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { PasswordInput } from '@/components/ui/password-input';
import { Field } from '@/components/ui/field';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { NativeSelect } from '@/components/ui/native-select';
import { CheckboxField } from '@/components/ui/checkbox';
import { Text } from '@/components/ui/text';
import { Code } from '@/components/ui/code';
import { Card } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Spinner } from '@/components/ui/spinner';
import { Separator } from '@/components/ui/separator';
import { SettingsSection, SettingItem, ToggleSwitch, AdvancedOnly } from './settings-section';
import { PasskeysAndSessionsSection } from './account-security-links';
import { useAccountSecurityStore, isLegacyEncryptionType, type AppPasswordInfo, type ApiKeyInfo, type AppCredentialInput } from '@/stores/account-security-store';
import { useAuthStore } from '@/stores/auth-store';
import { useAccountStore } from '@/stores/account-store';
import { toast } from '@/stores/toast-store';
import { sanitizeI18nHtml } from '@/lib/email-sanitization';
import { isPasswordSession } from '@/lib/auth/password-session';
import { useConfig } from '@/hooks/use-config';
import { totpIssuer } from '@/lib/totp-issuer';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { TermInfo } from '@/components/ui/term';
import { IconButton } from '@/components/ui/icon-button';
import { useConfirmDialog } from '@/hooks/use-confirm-dialog';
import { MailAppsSetup } from './mail-apps-setup';
import { MaskedAddressesSection } from './masked-addresses-section';

/** A block's small heading inside a section: its icon, the heading at body size, anything after it. */
function SubHeading({ icon: Icon, title, className, children }: { icon: ComponentType<SVGProps<SVGSVGElement>>; title: string; className?: string; children?: ReactNode }) {
  return (
    <div className={className ?? 'flex items-center gap-2'}>
      <Icon className="xs-ic" data-tone="muted" aria-hidden="true" />
      <h4 data-search-label={title} className="xs-heading" data-level="5">{title}</h4>
      {children}
    </div>
  );
}

function PasswordChangeSection() {
  const t = useTranslations('settings.security');
  const tLogin = useTranslations('login');
  const { changePassword, isSaving, otpEnabled } = useAccountSecurityStore();
  const [currentPassword, setCurrentPassword] = useState('');
  const [otpCode, setOtpCode] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (newPassword.length < 8) {
      setError(t('password.error_min_length'));
      return;
    }
    if (newPassword !== confirmPassword) {
      setError(t('password.error_mismatch'));
      return;
    }

    try {
      await changePassword(currentPassword, newPassword, otpEnabled ? otpCode : undefined);
      setCurrentPassword('');
      setOtpCode('');
      setNewPassword('');
      setConfirmPassword('');
      // Stalwart revokes the account's tokens with the old password, refresh
      // token included, so a password plus TOTP session ends here (#1432).
      if (useAuthStore.getState().authMode !== 'basic') {
        toast.success(t('password.success'), t('password.sign_in_again'));
        void useAuthStore.getState().logout({ endProviderSession: false });
        return;
      }
      toast.success(t('password.success'));
    } catch (err) {
      const msg = err instanceof Error ? err.message : t('password.error_generic');
      setError(msg);
      toast.error(t('password.error_title'), msg);
    }
  };

  return (
    <div className="space-y-4">
      <SubHeading icon={Key} title={t('password.title')} className="flex items-center gap-2 mb-2" />
      <form onSubmit={handleSubmit} className="space-y-3">
        <Field label={t('password.current')}>
          <PasswordInput
            value={currentPassword}
            onChange={(e) => setCurrentPassword(e.target.value)}
            required
            autoComplete="current-password"
            showLabel={tLogin('show_password')}
            hideLabel={tLogin('hide_password')}
          />
        </Field>
        {otpEnabled && (
          <Field label={t('totp.verification_code')}>
            <Input
              value={otpCode}
              onChange={(e) => setOtpCode(e.target.value)}
              required
              inputMode="numeric"
              autoComplete="one-time-code"
              maxLength={6}
            />
          </Field>
        )}
        <Field label={t('password.new')}>
          <PasswordInput
            value={newPassword}
            onChange={(e) => setNewPassword(e.target.value)}
            required
            minLength={8}
            autoComplete="new-password"
            showLabel={tLogin('show_password')}
            hideLabel={tLogin('hide_password')}
          />
        </Field>
        <Field label={t('password.confirm')}>
          <Input
            type="password"
            value={confirmPassword}
            onChange={(e) => setConfirmPassword(e.target.value)}
            required
            minLength={8}
            autoComplete="new-password"
          />
        </Field>
        {error && (
          <Text as="p" size="xs" tone="bad">{error}</Text>
        )}
        <Button
          type="submit"
          size="sm"
          loading={isSaving}
          disabled={isSaving || !currentPassword || !newPassword || !confirmPassword || (otpEnabled && !otpCode.trim())}
        >
          {t('password.submit')}
        </Button>
      </form>
    </div>
  );
}

function generateTotp(accountLabel: string, issuer: string): { totp: OTPAuth.TOTP; url: string } {
  const totp = new OTPAuth.TOTP({
    issuer,
    label: accountLabel || 'account',
    algorithm: 'SHA1',
    digits: 6,
    period: 30,
    secret: new OTPAuth.Secret({ size: 20 }),
  });
  return { totp, url: totp.toString() };
}

function TotpSection() {
  const t = useTranslations('settings.security');
  const { otpEnabled, enableTotp, disableTotp, isSaving, isLoadingAuth } = useAccountSecurityStore();
  const { client } = useAuthStore();
  const { appName } = useConfig();

  const [setupUrl, setSetupUrl] = useState<string | null>(null);
  const [setupTotp, setSetupTotp] = useState<OTPAuth.TOTP | null>(null);
  const [qrDataUrl, setQrDataUrl] = useState<string | null>(null);
  const [password, setPassword] = useState('');
  const [otpCode, setOtpCode] = useState('');
  const [setupError, setSetupError] = useState<string | null>(null);
  const [disableOpen, setDisableOpen] = useState(false);

  useEffect(() => {
    if (!setupUrl) { setQrDataUrl(null); return; }
    let cancelled = false;
    // A 4-module white quiet zone in the image itself, so it scans on any theme's ground.
    QRCode.toDataURL(setupUrl, { width: 220, margin: 4 })
      .then((url) => { if (!cancelled) setQrDataUrl(url); })
      .catch(() => { /* ignore */ });
    return () => { cancelled = true; };
  }, [setupUrl]);

  const startSetup = () => {
    const { totp, url } = generateTotp(client?.getUsername() ?? 'account', totpIssuer(appName));
    setSetupTotp(totp);
    setSetupUrl(url);
    setPassword('');
    setOtpCode('');
    setSetupError(null);
  };

  const cancelSetup = () => {
    setSetupTotp(null);
    setSetupUrl(null);
    setPassword('');
    setOtpCode('');
    setSetupError(null);
  };

  const confirmSetup = async () => {
    if (!setupTotp || !setupUrl) return;
    if (!password) { setSetupError(t('totp.password_required')); return; }
    if (!otpCode.trim()) { setSetupError(t('totp.code_required')); return; }
    if (setupTotp.validate({ token: otpCode.trim(), window: 1 }) === null) {
      setSetupError(t('totp.code_invalid'));
      return;
    }

    try {
      await enableTotp(password, setupUrl, otpCode.trim());
      cancelSetup();
      toast.success(t('totp.enabled'));
    } catch (err) {
      setSetupError(err instanceof Error ? err.message : t('totp.enable_error'));
    }
  };

  const handleDisable = async () => {
    if (!password) { setSetupError(t('totp.password_required')); return; }
    if (!otpCode.trim()) { setSetupError(t('totp.code_required')); return; }
    try {
      await disableTotp(password, otpCode);
      setDisableOpen(false);
      setPassword('');
      setOtpCode('');
      setSetupError(null);
      toast.success(t('totp.disabled'));
    } catch (err) {
      setSetupError(err instanceof Error ? err.message : t('totp.disable_error'));
    }
  };

  const handleToggle = (enable: boolean) => {
    setSetupError(null);
    if (enable) {
      startSetup();
    } else {
      setDisableOpen(true);
      setPassword('');
      setOtpCode('');
    }
  };

  if (isLoadingAuth) {
    return (
      <SettingItem label={t('totp.label')} description={t('totp.description')}>
        <Spinner size="sm" />
      </SettingItem>
    );
  }

  return (
    <div className="space-y-3">
      <SettingItem label={t('totp.label')} description={t('totp.description')} term="totp">
        <ToggleSwitch
          checked={otpEnabled || !!setupUrl}
          onChange={handleToggle}
          disabled={isSaving}
        />
      </SettingItem>

      {setupUrl && (
        <Card ground="sunken" className="ms-4 p-3 gap-3">
          <Text as="p" size="xs" tone="muted">{t('totp.setup_instructions')}</Text>
          {qrDataUrl && (
            <div className="flex justify-center">
              <img src={qrDataUrl} alt="TOTP QR code" />
            </div>
          )}
          <div className="flex items-center gap-2">
            <Code dir="ltr" className="flex-1 truncate">{setupUrl}</Code>
          </div>
          <Field label={t('password.current')}>
            <Input type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="current-password" />
          </Field>
          <Field label={t('totp.verification_code')}>
            <Input value={otpCode} onChange={(e) => setOtpCode(e.target.value)} inputMode="numeric" maxLength={6} />
          </Field>
          {setupError && <Text as="p" size="xs" tone="bad">{setupError}</Text>}
          <div className="flex gap-2">
            <Button size="sm" onClick={confirmSetup} loading={isSaving} disabled={isSaving || !password || !otpCode}>
              {t('totp.confirm')}
            </Button>
            <Button size="sm" variant="ghost" onClick={cancelSetup}>{t('app_passwords.cancel')}</Button>
          </div>
        </Card>
      )}

      {disableOpen && (
        <Card ground="sunken" className="ms-4 p-3 gap-2">
          <Text as="p" size="xs" tone="muted">{t('totp.disable_confirm_prompt')}</Text>
          <Input
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder={t('password.current')}
            aria-label={t('password.current')}
            autoComplete="current-password"
          />
          <Input
            value={otpCode}
            onChange={(e) => setOtpCode(e.target.value)}
            placeholder={t('totp.verification_code')}
            aria-label={t('totp.verification_code')}
            inputMode="numeric"
            autoComplete="one-time-code"
            maxLength={6}
          />
          {setupError && <Text as="p" size="xs" tone="bad">{setupError}</Text>}
          <div className="flex gap-2">
            <Button size="sm" variant="destructive" onClick={handleDisable} loading={isSaving} disabled={isSaving || !password || !otpCode.trim()}>
              {t('totp.disable')}
            </Button>
            <Button size="sm" variant="ghost" onClick={() => { setDisableOpen(false); setPassword(''); setSetupError(null); }}>
              {t('app_passwords.cancel')}
            </Button>
          </div>
        </Card>
      )}
    </div>
  );
}

function parseIpList(raw: string): string[] {
  return raw
    .split(/[\s,]+/)
    .map((s) => s.trim())
    .filter(Boolean);
}

function CredentialRow({ entry, onRemove, isSaving, deleteLabel }: { entry: AppPasswordInfo | ApiKeyInfo; onRemove: (id: string) => void; isSaving: boolean; deleteLabel: string }) {
  return (
    <Card ground="sunken">
      <div className="flex items-start justify-between py-2 px-3 gap-2">
        <div className="flex flex-col min-w-0 flex-1">
          <Text size="sm" truncate>{entry.description || entry.id}</Text>
          {entry.createdAt && (
            <Text size="xs" tone="muted">
              {new Date(entry.createdAt).toLocaleDateString()}
              {entry.expiresAt ? ` · expires ${new Date(entry.expiresAt).toLocaleDateString()}` : ''}
            </Text>
          )}
          {entry.allowedIps.length > 0 && (
            <div className="flex flex-wrap gap-1 mt-1">
              {entry.allowedIps.map((ip) => (
                <Code key={ip} dir="ltr">{ip}</Code>
              ))}
            </div>
          )}
        </div>
        <IconButton
          label={deleteLabel}
          onClick={() => onRemove(entry.id)}
          disabled={isSaving}
          tone="danger"
          className="shrink-0"
        >
          <Trash2 />
        </IconButton>
      </div>
    </Card>
  );
}

interface CredentialSectionProps {
  icon: typeof Smartphone;
  i18nNamespace: 'app_passwords' | 'api_keys';
  entries: Array<AppPasswordInfo | ApiKeyInfo>;
  onCreate: (input: AppCredentialInput) => Promise<{ id: string; secret: string }>;
  onRemove: (id: string) => Promise<void>;
}

function CredentialSection({ icon: Icon, i18nNamespace, entries, onCreate, onRemove }: CredentialSectionProps) {
  const t = useTranslations('settings.security');
  const tCommon = useTranslations('common');
  const tWording = useTranslations('uxs_wording');
  const tk = (key: string) => t(`${i18nNamespace}.${key}`);
  const { isSaving, isLoadingAuth } = useAccountSecurityStore();
  const [showAdd, setShowAdd] = useState(false);
  const [newDescription, setNewDescription] = useState('');
  const [expiresAt, setExpiresAt] = useState('');
  const [allowedIpsRaw, setAllowedIpsRaw] = useState('');
  // Expiry and allowed addresses are rarely needed, so they wait behind "More options".
  const [showMoreOptions, setShowMoreOptions] = useState(false);
  const [createdSecret, setCreatedSecret] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newDescription.trim()) return;

    try {
      const result = await onCreate({
        description: newDescription.trim(),
        expiresAt: expiresAt ? new Date(expiresAt).toISOString() : null,
        allowedIps: parseIpList(allowedIpsRaw),
      });
      setCreatedSecret(result.secret);
      setNewDescription('');
      setExpiresAt('');
      setAllowedIpsRaw('');
      setShowMoreOptions(false);
      setShowAdd(false);
      toast.success(tk('added'));
    } catch (err) {
      toast.error(tk('add_error'), err instanceof Error ? err.message : undefined);
    }
  };

  const { dialogProps: confirmProps, confirm } = useConfirmDialog();

  // A credential can't be brought back, so it asks first (R3).
  const handleRemove = async (id: string) => {
    const entry = entries.find((e) => e.id === id);
    const ok = await confirm({
      title: tk('delete_title'),
      message: t(`${i18nNamespace}.delete_message`, { name: entry?.description || id }),
      confirmText: tCommon('delete'),
      variant: 'destructive',
    });
    if (!ok) return;
    try {
      await onRemove(id);
      toast.success(tk('removed'));
    } catch (err) {
      toast.error(tk('remove_error'), err instanceof Error ? err.message : undefined);
    }
  };

  const handleCopySecret = () => {
    if (!createdSecret) return;
    navigator.clipboard.writeText(createdSecret).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    });
  };

  if (isLoadingAuth) {
    return (
      <div className="space-y-2">
        <SubHeading icon={Icon} title={tk('title')} className="flex items-center gap-2 mb-2" />
        <Spinner size="sm" />
      </div>
    );
  }

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between">
        <SubHeading icon={Icon} title={tk('title')}>
          {i18nNamespace === 'app_passwords' && <TermInfo id="app_password" />}
        </SubHeading>
        <Button variant="outline" size="sm" onClick={() => setShowAdd(!showAdd)}>
          <Plus className="w-3 h-3 me-1" />
          {tk('new')}
        </Button>
      </div>
      <Text as="p" size="xs" tone="muted">{tk('description')}</Text>

      {createdSecret && (
        <Card ground="sunken" className="p-3 gap-2">
          <Text as="p" size="xs" tone="muted">{tk('copy_now_warning')}</Text>
          <div className="flex items-center gap-2">
            <Code className="flex-1 break-all">
              {createdSecret}
            </Code>
            <Button variant="outline" size="sm" onClick={handleCopySecret}>
              {copied ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
            </Button>
          </div>
          <Button variant="ghost" size="sm" onClick={() => setCreatedSecret(null)}>
            {t('app_passwords.done')}
          </Button>
        </Card>
      )}

      {showAdd && (
        <Card ground="sunken" className="p-3">
          <form onSubmit={handleAdd} className="space-y-2">
            <Field label={tk('name_label')}>
              <Input
                value={newDescription}
                onChange={(e) => setNewDescription(e.target.value)}
                placeholder={tk('name_placeholder')}
                required
              />
            </Field>
            <Button
              type="button"
              variant="ghost"
              size="xs"
              tone="muted"
              aria-expanded={showMoreOptions}
              onClick={() => setShowMoreOptions((open) => !open)}
              leadingIcon={showMoreOptions ? <ChevronUp aria-hidden="true" /> : <ChevronDown aria-hidden="true" />}
            >
              {tWording('more_options')}
            </Button>
            {showMoreOptions && (<>
            <Field label={t('app_passwords.expires_label')}>
              <Input type="date" value={expiresAt} onChange={(e) => setExpiresAt(e.target.value)} />
            </Field>
            <Field label={t('app_passwords.allowed_ips_label')} hint={t('app_passwords.allowed_ips_hint')}>
              <Textarea
                mono
                value={allowedIpsRaw}
                onChange={(e) => setAllowedIpsRaw(e.target.value)}
                placeholder={t('app_passwords.allowed_ips_placeholder')}
                rows={2}
                dir="ltr"
              />
            </Field>
            </>)}
            <div className="flex gap-2">
              <Button type="submit" size="sm" loading={isSaving} disabled={isSaving || !newDescription.trim()}>
                {t('app_passwords.create')}
              </Button>
              <Button type="button" variant="ghost" size="sm" onClick={() => setShowAdd(false)}>
                {t('app_passwords.cancel')}
              </Button>
            </div>
          </form>
        </Card>
      )}

      {entries.length > 0 ? (
        <div className="space-y-1">
          {entries.map((entry) => (
            <CredentialRow key={entry.id} entry={entry} onRemove={handleRemove} isSaving={isSaving} deleteLabel={tCommon('delete')} />
          ))}
        </div>
      ) : (
        <Text as="p" size="xs" tone="muted">{tk('none')}</Text>
      )}
      <ConfirmDialog {...confirmProps} />
    </div>
  );
}

function AppPasswordsSection() {
  const { appPasswords, createAppPassword, removeAppPassword } = useAccountSecurityStore();
  return (
    <CredentialSection
      icon={Smartphone}
      i18nNamespace="app_passwords"
      entries={appPasswords}
      onCreate={createAppPassword}
      onRemove={removeAppPassword}
    />
  );
}

function ApiKeysSection() {
  const { apiKeys, createApiKey, removeApiKey } = useAccountSecurityStore();
  return (
    <CredentialSection
      icon={Terminal}
      i18nNamespace="api_keys"
      entries={apiKeys}
      onCreate={createApiKey}
      onRemove={removeApiKey}
    />
  );
}

function PublicKeysSection() {
  const t = useTranslations('settings.security');
  const tCommon = useTranslations('common');
  const tk = (key: string) => t(`public_keys.${key}`);
  const publicKeyId = useId();
  const {
    publicKeys,
    createPublicKey,
    removePublicKey,
    encryptionConfig,
    updateEncryptionAtRest,
    isSaving,
    isLoadingAuth,
  } = useAccountSecurityStore();

  const [showAdd, setShowAdd] = useState(false);
  const [description, setDescription] = useState('');
  const [publicKey, setPublicKey] = useState('');

  // Encryption config dialog state
  const [selectedKeyForEncryption, setSelectedKeyForEncryption] = useState<string | null>(null);
  const [selectedAlgorithm, setSelectedAlgorithm] = useState<'Aes128' | 'Aes256'>('Aes256');
  const [encryptOnAppend, setEncryptOnAppend] = useState(false);
  const [allowSpamTraining, setAllowSpamTraining] = useState(false);

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!description.trim() || !publicKey.trim()) return;

    try {
      await createPublicKey({
        description: description.trim(),
        key: publicKey.trim(),
      });
      setDescription('');
      setPublicKey('');
      setShowAdd(false);
      toast.success(tk('added'));
    } catch (err) {
      toast.error(tk('add_error'), err instanceof Error ? err.message : undefined);
    }
  };

  const { dialogProps: confirmProps, confirm } = useConfirmDialog();

  const handleRemove = async (id: string) => {
    const key = publicKeys.find((k) => k.id === id);
    const ok = await confirm({
      title: tk('delete_title'),
      message: t('public_keys.delete_message', { name: key?.description || id }),
      confirmText: tCommon('delete'),
      variant: 'destructive',
    });
    if (!ok) return;
    try {
      await removePublicKey(id);
      toast.success(tk('removed'));
    } catch (err) {
      toast.error(tk('remove_error'), err instanceof Error ? err.message : undefined);
    }
  };

  const handleToggleEncryption = async (keyId: string) => {
    const isCurrentlyActiveKey =
      encryptionConfig.type !== 'Disabled' && encryptionConfig.publicKeyId === keyId;

    if (isCurrentlyActiveKey) {
      // Turning it off changes how new mail is stored, so it asks first.
      const ok = await confirm({
        title: t('encryption.disable_title'),
        message: t('encryption.disable_message'),
        confirmText: t('encryption.disable_button'),
        variant: 'destructive',
      });
      if (!ok) return;
      try {
        await updateEncryptionAtRest({ type: 'Disabled' });
        toast.success(t('encryption.disabled_success'));
      } catch (err) {
        toast.error(t('encryption.error'), err instanceof Error ? err.message : undefined);
      }
    } else {
      // Open algorithm selection dialog for this key
      setSelectedKeyForEncryption(keyId);
      setSelectedAlgorithm('Aes256');
      setEncryptOnAppend(false);
      setAllowSpamTraining(false);
    }
  };

  const handleEnableEncryptionSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedKeyForEncryption) return;

    try {
      await updateEncryptionAtRest({
        type: selectedAlgorithm,
        publicKeyId: selectedKeyForEncryption,
        encryptOnAppend,
        allowSpamTraining,
      });
      setSelectedKeyForEncryption(null);
      toast.success(t('encryption.enabled_success'));
    } catch (err) {
      toast.error(t('encryption.error'), err instanceof Error ? err.message : undefined);
    }
  };

  if (isLoadingAuth) {
    return (
      <div className="space-y-2">
        <SubHeading icon={Lock} title={tk('title')} className="flex items-center gap-2 mb-2" />
        <Spinner size="sm" />
      </div>
    );
  }

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between">
        <SubHeading icon={Lock} title={t('encryption.section_title')}>
          <TermInfo id="encryption_at_rest" />
        </SubHeading>
        <Button variant="outline" size="sm" onClick={() => setShowAdd(!showAdd)}>
          <Plus className="w-3 h-3 me-1" />
          {tk('add')}
        </Button>
      </div>
      <Text as="p" size="xs" tone="muted">{t('encryption.description')}</Text>

      {showAdd && (
        <Card ground="sunken" className="p-3">
          <form onSubmit={handleAdd} className="space-y-2">
            <Field label={tk('name_label')}>
              <Input
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder={tk('name_placeholder')}
                required
              />
            </Field>
            <div>
              {/* The term button sits beside the label, not in it (a label holds only its field). */}
              <div className="mb-1 flex items-center gap-1">
                <Label htmlFor={publicKeyId}>{tk('key_label')}</Label>
                <TermInfo id="public_key" />
              </div>
              <Textarea
                mono
                id={publicKeyId}
                value={publicKey}
                onChange={(e) => setPublicKey(e.target.value)}
                placeholder={tk('key_placeholder')}
                rows={3}
                required
                dir="ltr"
              />
            </div>
            <div className="flex gap-2">
              <Button type="submit" size="sm" loading={isSaving} disabled={isSaving || !description.trim() || !publicKey.trim()}>
                {tk('add_submit')}
              </Button>
              <Button type="button" variant="ghost" size="sm" onClick={() => setShowAdd(false)}>
                {t('app_passwords.cancel')}
              </Button>
            </div>
          </form>
        </Card>
      )}

      {selectedKeyForEncryption && (
        <Card ground="sunken" className="p-3">
          <form onSubmit={handleEnableEncryptionSubmit} className="space-y-3">
          <h5 className="xs-heading" data-level="5">{t('encryption.configure_title')}</h5>

          {/* Only Stalwart 1.0.0 and 1.0.1 let the account pick a cipher; later
              versions take it from the key and refuse Aes128 / Aes256. */}
          {isLegacyEncryptionType(encryptionConfig.type) && (
            <Field label={t('encryption.algorithm_label')}>
              <NativeSelect
                value={selectedAlgorithm}
                onChange={(e) => setSelectedAlgorithm(e.target.value as 'Aes128' | 'Aes256')}
              >
                <option value="Aes256">AES-256</option>
                <option value="Aes128">AES-128</option>
              </NativeSelect>
            </Field>
          )}

          <div className="space-y-2">
            <CheckboxField
              checked={encryptOnAppend}
              onCheckedChange={(checked) => setEncryptOnAppend(checked === true)}
              label={t('encryption.encrypt_on_append')}
            />
            <CheckboxField
              checked={allowSpamTraining}
              onCheckedChange={(checked) => setAllowSpamTraining(checked === true)}
              label={t('encryption.allow_spam_training')}
            />
          </div>

          <div className="flex gap-2 pt-1">
            <Button type="submit" size="sm" loading={isSaving} disabled={isSaving}>
              {t('encryption.enable_button')}
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => setSelectedKeyForEncryption(null)}
            >
              {t('app_passwords.cancel')}
            </Button>
          </div>
          </form>
        </Card>
      )}

      {publicKeys.length > 0 ? (
        <div className="space-y-1">
          {publicKeys.map((key) => {
            const isEncryptedWithThisKey =
              encryptionConfig.type !== 'Disabled' && encryptionConfig.publicKeyId === key.id;

            return (
              <Card key={key.id} ground="sunken">
              <div className="flex items-start justify-between py-2 px-3 gap-2">
                <div className="flex flex-col min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <Text size="sm" weight="medium" truncate>{key.description || key.id}</Text>
                    {isEncryptedWithThisKey && (
                      <Badge variant="success">
                        {encryptionConfig.type === 'Aes128'
                          ? 'AES-128'
                          : encryptionConfig.type === 'Aes256'
                            ? 'AES-256'
                            : t('encryption.in_use')}
                      </Badge>
                    )}
                  </div>
                  {key.createdAt && (
                    <Text size="xs" tone="muted">
                      {new Date(key.createdAt).toLocaleDateString()}
                    </Text>
                  )}
                  <div className="mt-1 flex min-w-0">
                    <Code dir="ltr" className="truncate min-w-0">
                      {key.key}
                    </Code>
                  </div>
                </div>

                <div className="flex items-center gap-1 shrink-0">
                  <IconButton
                    label={isEncryptedWithThisKey ? t('encryption.disable_tooltip') : t('encryption.enable_tooltip')}
                    onClick={() => handleToggleEncryption(key.id)}
                    disabled={isSaving}
                    tone={isEncryptedWithThisKey ? undefined : 'muted'}
                  >
                    {isEncryptedWithThisKey ? <Lock className="xs-ic" data-tone="ok" /> : <Unlock />}
                  </IconButton>

                  <IconButton
                    label={tCommon('delete')}
                    onClick={() => handleRemove(key.id)}
                    disabled={isSaving || isEncryptedWithThisKey}
                    tone="danger"
                  >
                    <Trash2 />
                  </IconButton>
                </div>
              </div>
              </Card>
            );
          })}
        </div>
      ) : (
        <Text as="p" size="xs" tone="muted">{tk('none')}</Text>
      )}
      <ConfirmDialog {...confirmProps} />
    </div>
  );
}

export function AccountSecuritySettings() {
  const t = useTranslations('settings.security');
  const { isStalwart, isProbing, probe, fetchAll, fetchAuthInfo, fetchPublicKeys, fetchCryptoInfo } = useAccountSecurityStore();
  const { isAuthenticated, authMode, client } = useAuthStore();
  const activeAccount = useAccountStore((s) => s.getActiveAccount());
  // Identity-provider and access-token sign-ins hold no password to change
  // here, and mail apps need an app password instead.
  const withoutPassword = !isPasswordSession(authMode, activeAccount);

  // Wait for `client` before probing. On reload the persisted `isAuthenticated`
  // flips true before the async OAuth reconnect sets `client`; probing in that
  // window reads a null client, decides the server isn't Stalwart, and caches
  // that wrong verdict. Gating on `client` (which is set only after connect()
  // populates the session capabilities) makes the probe run with real data.
  useEffect(() => {
    if (isAuthenticated && client && isStalwart === null) {
      probe().then((detected) => {
        if (detected) {
          if (withoutPassword) {
            fetchAuthInfo();
            fetchPublicKeys();
            fetchCryptoInfo();
          } else {
            fetchAll();
          }
        }
      });
    }
  }, [isAuthenticated, client, isStalwart, probe, fetchAll, fetchAuthInfo, withoutPassword, fetchPublicKeys, fetchCryptoInfo]);

  // Until the probe has a verdict, show the spinner instead of guessing a
  // layout: switching layouts remounts every section below.
  if (isProbing || (isStalwart === null && isAuthenticated)) {
    return (
      <SettingsSection title={t('title')} description={t('description')}>
        <div className="flex items-center gap-2 py-4">
          <Spinner size="sm" />
          <Text size="sm" tone="muted">{t('detecting')}</Text>
        </div>
      </SettingsSection>
    );
  }

  if (isStalwart === false) {
    // Stalwart account-management isn't exposed (common for OAuth sessions,
    // whose tokens may lack the management capability).
    // Use t.raw (not t) because the message is hand-injected HTML; passing it
    // through t() makes next-intl try to parse the <a> tag and throw
    // INVALID_TAG.
    return (
      <SettingsSection id="devices" title={t('title')} description={t('description')}>
        <Text as="div" size="sm" tone="muted" className="py-4" dangerouslySetInnerHTML={{ __html: sanitizeI18nHtml(t.raw('not_available')) }} />
      </SettingsSection>
    );
  }

  return (
    <div className="space-y-8">
      {/* Sign-in: password and two-factor. Identity-provider and token
          sessions have neither here, so the page opens with the apps and
          devices section. */}
      {!withoutPassword && (
        <SettingsSection id="signin" title={t('title')} description={t('description')}>
          <div className="space-y-6">
            <PasswordChangeSection />
            <Separator />
            <div>
              {/* Named like its row, "Two-step sign-in", not "Two-factor authentication" (settings-p2-18). */}
              <SubHeading icon={Shield} title={t('totp.label')} className="flex items-center gap-2 mb-3">
                <TermInfo id="two_factor" />
              </SubHeading>
              <TotpSection />
            </div>
          </div>
        </SettingsSection>
      )}

      {/* Other apps and devices: a mail client, then the credentials it needs. */}
      <SettingsSection
        id="devices"
        title={withoutPassword ? t('title') : t('sections.devices')}
        description={withoutPassword ? t('description') : t('sections.devices_description')}
      >
        <div className="space-y-6">
          <MailAppsSetup />
          <Separator />
          <AppPasswordsSection />
          <AdvancedOnly>
            <Separator />
            <ApiKeysSection />
          </AdvancedOnly>
        </div>
      </SettingsSection>

      {/* XploreSuite: passkeys and the signed-in apps are Stalwart's own account screens. */}
      <PasskeysAndSessionsSection />

      <MaskedAddressesSection />

      <SettingsSection id="encryption" title={t('sections.encryption')} advanced>
        <PublicKeysSection />
      </SettingsSection>
    </div>
  );
}
