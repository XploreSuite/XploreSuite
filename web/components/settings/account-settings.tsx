"use client";

import { useState, useRef, useCallback, useMemo } from 'react';
import { useTranslations } from 'next-intl';
import { Check, GripVertical, Plus, Star, AlertCircle, ChevronRight, ChevronUp, ChevronDown, X, ExternalLink } from '@/components/icons';
import { useAuthStore } from '@/stores/auth-store';
import { useEmailStore } from '@/stores/email-store';
import { useAccountStore, type AccountEntry } from '@/stores/account-store';
import { useManagedAccountStore } from '@/stores/managed-account-store';
import type { SharedAccount } from '@/lib/jmap/types';
import { SettingsSection, SettingItem } from './settings-section';
import { Avatar } from '@/components/ui/avatar';
import { Button } from '@/components/ui/button';
import { IconButton } from '@/components/ui/icon-button';
import { Text } from '@/components/ui/text';
import { Progress } from '@/components/ui/progress';
import { StatusPill } from '@/components/ui/status-pill';
import { ListRow } from '@/components/ui/list-row';
import { DividedList } from '@/components/ui/divided-list';
import { useRouter } from '@/i18n/navigation';
import { getMaxAccounts, accountRowText, accountSharesAddress } from '@/lib/account-utils';
import { formatFileSize } from '@/lib/utils';
import { toUnicodeDomain, toUnicodeEmail } from '@/lib/idn';
import { IS_LITE } from '@/lib/lite';
import { liteSignInMethod } from '@/lib/auth/lite-tokens';
import { usePolicyStore } from '@/stores/policy-store';
import { AccountArchiveSettings } from './account-archive-settings';
import { SignOutRow } from './sign-out-row';
import { UnavailableNote } from './office-settings';
import { YourNameRow } from './your-name-row';
import { EmailAddressesSection } from './identity-settings';
import { MultipleAccountsSection } from './layout-settings';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { useConfirmDialog } from '@/hooks/use-confirm-dialog';
import { useConfig } from '@/hooks/use-config';

function hostnameOf(serverUrl: string): string {
  try { return toUnicodeDomain(new URL(serverUrl).hostname); } catch { return serverUrl; }
}

// First scoped settings tab to land on for a shared account, by capability.
// Mirrors the scoped-tab gating in the settings page. null = nothing editable.
function firstScopedTab(caps: SharedAccount['capabilities']): string | null {
  if (caps.sieve) return 'filters';
  if (caps.mail) return 'vacation';
  if (caps.calendars) return 'calendar';
  if (caps.contacts) return 'contacts';
  return null;
}

export function AccountSettings() {
  const t = useTranslations('settings.account');
  const tXsAccount = useTranslations('xs_settings.account');
  const tCommon = useTranslations('common');
  const tSidebar = useTranslations('sidebar');
  const router = useRouter();
  const removeAccount = useAuthStore((s) => s.removeAccount);
  const { dialogProps: confirmDialogProps, confirm } = useConfirmDialog();
  const { username, serverUrl, isDemoMode, primaryIdentity, authMode, client } = useAuthStore();
  const { accountManagementUrl, accountManagementLabel } = useConfig();
  const activeAccountId = useAuthStore((s) => s.activeAccountId);
  const switchAccount = useAuthStore((s) => s.switchAccount);
  const setManagedAccount = useManagedAccountStore((s) => s.setManagedAccount);
  const archiveEnabled = usePolicyStore((s) => s.isFeatureEnabled('accountArchiveEnabled')) && !IS_LITE && !isDemoMode;

  // Shared/group accounts delegated to this session (excludes the user's own
  // primary account). These can be drilled into for scoped settings editing.
  const sharedAccounts = useMemo<SharedAccount[]>(
    () => (client?.getSharedAccounts() ?? []).filter((a) => !a.isPrimary),
    [client],
  );
  const { quota } = useEmailStore();
  const accounts = useAccountStore((s) => s.accounts);
  const setDefaultAccount = useAccountStore((s) => s.setDefaultAccount);
  const reorderAccounts = useAccountStore((s) => s.reorderAccounts);
  const account = useAccountStore((s) => activeAccountId ? s.getAccountById(activeAccountId) : undefined);

  const [dragOverIndex, setDragOverIndex] = useState<number | null>(null);
  const draggedIndexRef = useRef<number | null>(null);

  const quotaPercentage = quota && quota.total > 0 ? Math.min(Math.round((quota.used / quota.total) * 100), 100) : 0;
  // Every Lite sign-in ends as a token session (authMode 'oauth'): a password
  // one is still a password sign-in to the person who typed it.
  const signedInWithPassword = IS_LITE && authMode === 'oauth' && !!account && liteSignInMethod(account.cookieSlot) === 'password';
  // Shown when there is no identity to edit: the name the app knows.
  const displayName = primaryIdentity?.name || account?.displayName || (isDemoMode ? 'Nora Lindqvist' : undefined);
  const email = primaryIdentity?.email || account?.email || username;
  const max = getMaxAccounts();

  const handleDragStart = useCallback((e: React.DragEvent, index: number) => {
    draggedIndexRef.current = index;
    e.dataTransfer.effectAllowed = 'move';
    e.dataTransfer.setData('text/plain', String(index));
  }, []);

  const handleDragOver = useCallback((e: React.DragEvent, index: number) => {
    e.preventDefault();
    e.dataTransfer.dropEffect = 'move';
    setDragOverIndex(index);
  }, []);

  const handleDrop = useCallback((e: React.DragEvent, dropIndex: number) => {
    e.preventDefault();
    setDragOverIndex(null);
    const fromIndex = draggedIndexRef.current;
    if (fromIndex === null || fromIndex === dropIndex) return;
    const next = accounts.map((a) => a.id);
    const [moved] = next.splice(fromIndex, 1);
    next.splice(dropIndex, 0, moved);
    reorderAccounts(next);
  }, [accounts, reorderAccounts]);

  const handleDragEnd = useCallback(() => {
    draggedIndexRef.current = null;
    setDragOverIndex(null);
  }, []);

  const moveAccount = useCallback((from: number, to: number) => {
    if (to < 0 || to >= accounts.length || from === to) return;
    const next = accounts.map((a) => a.id);
    const [moved] = next.splice(from, 1);
    next.splice(to, 0, moved);
    reorderAccounts(next);
  }, [accounts, reorderAccounts]);

  const handleSwitch = useCallback((id: string) => {
    if (id === activeAccountId) return;
    void switchAccount(id);
  }, [activeAccountId, switchAccount]);

  // The switcher has no remove button on its rows; an account you're not in
  // is removed here ("Manage accounts…" leads to this list).
  const handleRemove = useCallback(async (target: AccountEntry) => {
    const ok = await confirm({
      title: tSidebar('remove_account_title'),
      message: tSidebar('remove_account_confirm', { account: toUnicodeEmail(target.email || target.username) }),
      confirmText: tSidebar('remove_account'),
      variant: 'destructive',
    });
    if (ok) removeAccount(target.id);
  }, [confirm, removeAccount, tSidebar]);

  const handleAddAccount = useCallback(() => {
    router.push(`/login?mode=add-account` as never);
  }, [router]);

  // Enter scoped settings mode for a shared/group account: set the managed
  // account, then steer the settings panel to its first editable tab via the
  // existing 'settings-tab-change' event the page already listens for.
  const handleManageShared = useCallback((account: SharedAccount) => {
    const tab = firstScopedTab(account.capabilities);
    if (!tab) return;
    setManagedAccount(account);
    window.dispatchEvent(new CustomEvent('settings-tab-change', { detail: tab }));
  }, [setManagedAccount]);

  return (
    <div className="space-y-8">
      <SettingsSection id="profile" title={t('title')} description={t('description')}>
        {/* One name: the primary address's, what recipients see (settings-p2-2).
            Stalwart's principal description is an admin's field and isn't shown. */}
        <YourNameRow fallbackName={displayName} />

        {/* XploreSuite: a profile photo needs a field on the server's account (follow-up); until
            then the initials stand in, and the row says why it can't be changed. */}
        <SettingItem label={tXsAccount('photo.label')} description={tXsAccount('photo.description')}>
          <div className="xs-set-mode">
            <Avatar name={displayName} email={email ?? undefined} contactPhoto={null} disableImages size="lg" />
            <Button type="button" variant="secondary" size="sm" disabled>{tXsAccount('photo.button')}</Button>
          </div>
          <UnavailableNote>{tXsAccount('photo.unavailable')}</UnavailableNote>
        </SettingItem>

        {/* Email Address */}
        <SettingItem label={t('email.label')}>
          <Text dir={email ? 'ltr' : undefined}>{email ? toUnicodeEmail(email) : tCommon('unknown')}</Text>
        </SettingItem>

        {/* Username / Login (show when it differs from email) */}
        {username && username !== email && (
          <SettingItem label={t('username_label')}>
            <Text dir="ltr">{toUnicodeEmail(username)}</Text>
          </SettingItem>
        )}

        {/* Authentication Method */}
        <SettingItem label={t('auth_method_label')}>
          <div className="flex flex-col items-end gap-1 text-end">
            <Text>
              {authMode === 'oauth' && !signedInWithPassword
                ? t('auth_method_oauth')
                : authMode === 'token' ? t('auth_method_token') : t('auth_method_basic')}
            </Text>
            {/* The server's own page for 2FA and app passwords (#1570). */}
            {accountManagementUrl && (
              <a
                href={accountManagementUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="xs-link inline-flex items-center gap-1"
              >
                {accountManagementLabel || t('account_management_link')}
                <ExternalLink className="xs-ic" data-size="xs" aria-hidden="true" />
              </a>
            )}
          </div>
        </SettingItem>

        {/* Server */}
        <SettingItem label={t('server.label')} advanced term="jmap">
          <Text truncate className="max-w-xs">
            {serverUrl || tCommon('unknown')}
          </Text>
        </SettingItem>

        {/* Storage */}
        {quota && quota.total > 0 && (
          <SettingItem
            label={t('storage.label')}
            description={t('storage.used', {
              used: formatFileSize(quota.used),
              total: formatFileSize(quota.total),
            })}
          >
            <div className="flex flex-col items-end gap-1">
              <Text>
                {t('storage.percentage', { percent: quotaPercentage })}
              </Text>
              <div className="w-32">
                <Progress value={quotaPercentage} label={t('storage.label')} size="sm" />
              </div>
            </div>
          </SettingItem>
        )}

        {/* Demo mode indicator */}
        {isDemoMode && (
          <SettingItem label={t('account_type_label')}>
            <StatusPill tone="warn">{t('demo_account')}</StatusPill>
          </SettingItem>
        )}

        <SignOutRow />
      </SettingsSection>

      <EmailAddressesSection />

      {/* Logged-in accounts list */}
      {accounts.length > 0 && (
        <SettingsSection
          id="browser"
          title={t('accounts.title')}
          // "Drag to change the order" says nothing with one account.
          description={accounts.length > 1 ? t('accounts.description') : undefined}
        >
          <div className="space-y-2">
            <DividedList as="div" role="list">
            {accounts.map((a, index) => (
              <AccountRow
                key={a.id}
                account={a}
                text={accountRowText(a, accounts)}
                showServer={a.hasError || accountSharesAddress(a, accounts)}
                canReorder={accounts.length > 1}
                index={index}
                isActive={a.id === activeAccountId}
                isFirst={index === 0}
                isLast={index === accounts.length - 1}
                isDragOver={dragOverIndex === index}
                onDragStart={handleDragStart}
                onDragOver={handleDragOver}
                onDrop={handleDrop}
                onDragEnd={handleDragEnd}
                onMoveUp={() => moveAccount(index, index - 1)}
                onMoveDown={() => moveAccount(index, index + 1)}
                onSwitch={() => handleSwitch(a.id)}
                onSetDefault={() => setDefaultAccount(a.id)}
                onRemove={() => void handleRemove(a)}
                labels={{
                  active: t('accounts.active'),
                  default: t('accounts.default_badge'),
                  setDefault: t('accounts.set_default'),
                  switchTo: t('accounts.switch_to'),
                  moveUp: t('accounts.move_up'),
                  moveDown: t('accounts.move_down'),
                  dragHandle: t('accounts.drag_handle'),
                  remove: tSidebar('remove_account'),
                }}
              />
            ))}
            </DividedList>

            {accounts.length < max && (
              <Button
                variant="outline"
                size="sm"
                onClick={handleAddAccount}
                className="w-full"
              >
                <Plus className="w-4 h-4 me-2" />
                {t('accounts.add')}
              </Button>
            )}
          </div>
        </SettingsSection>
      )}

      <ConfirmDialog {...confirmDialogProps} />

      {archiveEnabled && <AccountArchiveSettings />}

      <MultipleAccountsSection />

      {/* Shared / group accounts delegated to this session. Clicking one drills
          into a scoped settings view (filters, vacation, calendars, contacts). */}
      {sharedAccounts.length > 0 && (
        <SettingsSection id="shared" title={t('shared_accounts.title')} description={t('shared_accounts.description')}>
          <DividedList as="div">
            {sharedAccounts.map((acc) => {
              const editable = firstScopedTab(acc.capabilities) !== null;
              return (
                <ListRow
                  key={acc.id}
                  dot={false}
                  disabled={!editable}
                  onSelect={() => handleManageShared(acc)}
                  leading={<Avatar name={acc.name} size="md" disableFavicon />}
                  from={acc.name}
                  meta={<ChevronRight className="xs-ic" data-tone="muted" data-size="sm" aria-hidden="true" />}
                  snippet={t('shared_accounts.shared_label')}
                />
              );
            })}
          </DividedList>
        </SettingsSection>
      )}
    </div>
  );
}

interface AccountRowProps {
  account: AccountEntry;
  text: { title: string; subtitle: string | null };
  /** The server line: only for an account in trouble or a shared address. */
  showServer: boolean;
  /** Dragging and the arrows: only with two accounts or more. */
  canReorder: boolean;
  index: number;
  isActive: boolean;
  isFirst: boolean;
  isLast: boolean;
  isDragOver: boolean;
  onDragStart: (e: React.DragEvent, index: number) => void;
  onDragOver: (e: React.DragEvent, index: number) => void;
  onDrop: (e: React.DragEvent, index: number) => void;
  onDragEnd: () => void;
  onMoveUp: () => void;
  onMoveDown: () => void;
  onSwitch: () => void;
  onSetDefault: () => void;
  onRemove: () => void;
  labels: {
    active: string;
    default: string;
    setDefault: string;
    switchTo: string;
    moveUp: string;
    moveDown: string;
    dragHandle: string;
    remove: string;
  };
}

function AccountRow({
  account,
  text,
  showServer,
  canReorder,
  index,
  isActive,
  isFirst,
  isLast,
  isDragOver,
  onDragStart,
  onDragOver,
  onDrop,
  onDragEnd,
  onMoveUp,
  onMoveDown,
  onSwitch,
  onSetDefault,
  onRemove,
  labels,
}: AccountRowProps) {
  return (
    <ListRow
      layout="free"
      rowRole="listitem"
      data-selected={isActive ? '' : undefined}
      checked={isDragOver}
      draggable={canReorder}
      onDragStart={(e) => onDragStart(e, index)}
      onDragOver={(e) => onDragOver(e, index)}
      onDrop={(e) => onDrop(e, index)}
      onDragEnd={onDragEnd}
    >
      <div className="flex items-center gap-3">
      {canReorder && (
        <span className="cursor-grab active:cursor-grabbing flex-shrink-0" title={labels.dragHandle}>
          <GripVertical className="xs-ic" data-tone="muted" data-size="sm" />
        </span>
      )}

      <div className="flex-shrink-0">
        <Avatar
          name={account.displayName || account.label}
          email={account.email || account.username}
          size="md"
          disableFavicon
          fallbackColor={account.avatarColor}
        />
      </div>

      {/* A row action, not the row: the switch button holds the account's text. */}
      <Button
        variant="ghost"
        row
        onClick={onSwitch}
        disabled={isActive}
        className="min-w-0 flex-1"
        title={isActive ? labels.active : labels.switchTo}
      >
        <span className="flex min-w-0 flex-col items-start text-start">
          <span className="flex items-center gap-1.5">
            <Text weight="medium" className="wrap-anywhere" title={toUnicodeEmail(text.title)}>
              {toUnicodeEmail(text.title)}
            </Text>
            {isActive && <Check className="xs-ic" data-tone="primary" data-size="xs" aria-label={labels.active} />}
            {account.isDefault && (
              <Star className="xs-ic" data-tone="warn" data-size="xs" fill="currentColor" aria-label={labels.default} />
            )}
          </span>
          {text.subtitle && (
            <Text as="span" size="xs" tone="muted" dir="ltr" className="wrap-anywhere rtl:text-right">
              {toUnicodeEmail(text.subtitle)}
            </Text>
          )}
          {showServer && (
            <span className="flex items-center gap-1 mt-0.5" data-testid="account-server">
              {account.hasError && <AlertCircle className="xs-ic" data-tone="bad" data-size="xs" />}
              <Text size="xs" tone="muted" truncate>
                {hostnameOf(account.serverUrl)}
              </Text>
            </span>
          )}
        </span>
      </Button>

      <div className="flex items-center gap-0.5 flex-shrink-0">
        {!account.isDefault && (
          <IconButton label={labels.setDefault} tone="muted" onClick={onSetDefault}>
            <Star aria-hidden="true" />
          </IconButton>
        )}
        {canReorder && (<>
        <IconButton label={labels.moveUp} tone="muted" onClick={onMoveUp} disabled={isFirst}>
          <ChevronUp aria-hidden="true" />
        </IconButton>
        <IconButton label={labels.moveDown} tone="muted" onClick={onMoveDown} disabled={isLast}>
          <ChevronDown aria-hidden="true" />
        </IconButton>
        </>)}
        {!isActive && (
          <IconButton label={labels.remove} tone="danger" onClick={onRemove}>
            <X aria-hidden="true" />
          </IconButton>
        )}
      </div>
      </div>
    </ListRow>
  );
}
