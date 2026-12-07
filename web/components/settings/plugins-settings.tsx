'use client';

import { useState, useEffect, useRef } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { usePluginStore } from '@/stores/plugin-store';
import { usePolicyStore } from '@/stores/policy-store';
import { useConfig } from '@/hooks/use-config';
import { SettingsSection, SettingItem, Select, ToggleSwitch } from './settings-section';
import { Puzzle, Lock, Server, Upload, Trash2 } from '@/components/icons';
import { toast } from '@/stores/toast-store';
import { Badge } from '@/components/ui/badge';
import { Banner } from '@/components/ui/banner';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible';
import { EmptyState } from '@/components/ui/empty-state';
import { Input } from '@/components/ui/input';
import { Separator } from '@/components/ui/separator';
import { Text } from '@/components/ui/text';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { PluginPermissionList } from '@/components/plugins/plugin-permission-list';
import type { InstalledPlugin, SettingFieldSchema } from '@/lib/plugin-types';
import { effectiveSettings } from '@/lib/plugin-settings';
import { PLUGIN_REFUSED_ERROR } from '@/lib/outgoing-hosts';
import { lookup } from '@/lib/plugin-sandbox/plugin-i18n';
import { forgetCredentials, listConnectedAccounts, type ConnectedAccount } from '@/lib/plugin-sandbox/connect-dialog';
import { forwardApprovals, revokeForwardApproval } from '@/lib/plugin-sandbox/forward-approvals';

/** Errors the store records as codes, so they can be shown translated. */
const ERROR_CODES = new Set(['user-plugins-off', 'approval-unavailable', 'approval-denied', 'approval-pending', 'auto-disabled']);

export function PluginsSettings() {
  const t = useTranslations('plugins.settings');
  const { plugins, installPlugin, uninstallPlugin, enablePlugin, disablePlugin, updatePluginSettings, initializePlugins, initialized } = usePluginStore();
  const { isFeatureEnabled, isPluginForceEnabled, fetchPolicy, loaded } = usePolicyStore();
  const { demoMode } = useConfig();
  const [expandedPlugin, setExpandedPlugin] = useState<string | null>(null);
  const [installing, setInstalling] = useState(false);
  const [installError, setInstallError] = useState<string | null>(null);
  const [removing, setRemoving] = useState<InstalledPlugin | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!loaded) {
      fetchPolicy();
    }
    initializePlugins();
  }, [fetchPolicy, initializePlugins, loaded]);

  // Listen for "expand this plugin" events fired by the settings search when
  // the user clicks a plugin-setting sub-result. Expanding the card mounts
  // the per-field rows so the highlight effect can find them.
  useEffect(() => {
    const handler = (e: Event) => {
      const id = (e as CustomEvent<{ pluginId: string }>).detail?.pluginId;
      if (id) setExpandedPlugin(id);
    };
    window.addEventListener('settings-plugin-expand', handler);
    return () => window.removeEventListener('settings-plugin-expand', handler);
  }, []);

  if (!isFeatureEnabled('pluginsEnabled')) {
    return null;
  }

  const uploadsAllowed = isFeatureEnabled('pluginsUploadEnabled') && !demoMode;
  const requireApproval = isFeatureEnabled('requirePluginApproval');

  const handleToggle = async (plugin: InstalledPlugin) => {
    if (!initialized) return;

    if (plugin.forceEnabled || isPluginForceEnabled(plugin.id)) {
      toast.info(t('toast_forced', { name: plugin.name }));
      return;
    }

    if (plugin.enabled) {
      disablePlugin(plugin.id);
      toast.info(t('toast_disabled', { name: plugin.name }));
      return;
    }
    await enablePlugin(plugin.id);
    const after = usePluginStore.getState().plugins.find((p) => p.id === plugin.id);
    if (after?.enabled) {
      toast.success(t('toast_enabled', { name: plugin.name }));
    } else if (after?.error === 'approval-pending') {
      toast.info(t('toast_approval_requested', { name: plugin.name }));
    }
  };

  const handleInstall = async (file: File | undefined) => {
    if (!file) return;
    setInstalling(true);
    setInstallError(null);
    try {
      const result = await installPlugin(file);
      if (!result.success) {
        setInstallError(
          result.reason === 'uploads-disabled' ? t('install_uploads_off')
            : result.reason === 'managed-id' ? t('install_managed_id')
            : result.reason === 'removed-permission' ? t('install_permission_removed', { permission: result.permission ?? '' })
            : t('install_invalid', { details: result.error ?? '' }),
        );
        return;
      }
      toast.success(result.approvalStatus === 'pending'
        ? t('toast_installed_pending')
        : t('toast_installed'));
    } finally {
      setInstalling(false);
      if (fileInput.current) fileInput.current.value = '';
    }
  };

  return (
    <SettingsSection
      id="plugins"
      title={t('title')}
      description={demoMode ? t('description_demo') : uploadsAllowed ? t('description_uploads') : t('description')}
    >
      {uploadsAllowed && (
        <div className="space-y-2">
          <div className="flex flex-wrap items-center gap-2">
            <Button
              variant="outline"
              size="sm"
              onClick={() => fileInput.current?.click()}
              loading={installing}
              leadingIcon={<Upload />}
            >
              {t('install_button')}
            </Button>
            <Text size="xs" tone="muted">
              {requireApproval ? t('install_hint_approval') : t('install_hint')}
            </Text>
            <input
              ref={fileInput}
              type="file"
              accept=".zip,application/zip"
              className="sr-only"
              aria-label={t('install_button')}
              onChange={(e) => handleInstall(e.target.files?.[0])}
            />
          </div>
          {installError && (
            <Banner variant="danger" role="alert" textClassName="break-words">{installError}</Banner>
          )}
        </div>
      )}

      {plugins.length === 0 ? (
        <EmptyState
          icon={Puzzle}
          title={t('empty_title')}
          description={demoMode ? t('empty_demo') : uploadsAllowed ? t('empty_uploads') : t('empty_admin')}
        />
      ) : (
        <div className="space-y-2">
          {plugins.map(plugin => (
            <PluginCard
              key={plugin.id}
              plugin={plugin}
              isExpanded={expandedPlugin === plugin.id}
              isForceEnabled={plugin.forceEnabled || isPluginForceEnabled(plugin.id)}
              controlsDisabled={!initialized}
              onToggleExpand={() => setExpandedPlugin(expandedPlugin === plugin.id ? null : plugin.id)}
              onToggle={() => handleToggle(plugin)}
              onRemove={() => setRemoving(plugin)}
              onUpdateSettings={(settings) => updatePluginSettings(plugin.id, settings)}
            />
          ))}
        </div>
      )}

      {!initialized && plugins.length > 0 && (
        <Text as="p" size="xs" tone="muted">{t('syncing')}</Text>
      )}

      <ConfirmDialog
        isOpen={removing !== null}
        onClose={() => setRemoving(null)}
        onConfirm={() => {
          if (removing) {
            uninstallPlugin(removing.id);
            toast.info(t('toast_removed', { name: removing.name }));
          }
          setRemoving(null);
        }}
        title={t('remove_title', { name: removing?.name ?? '' })}
        message={t('remove_message')}
        confirmText={t('remove_confirm')}
        variant="destructive"
      />
    </SettingsSection>
  );
}

// ─── Plugin Card ─────────────────────────────────────────────

interface PluginCardProps {
  plugin: InstalledPlugin;
  isExpanded: boolean;
  isForceEnabled: boolean;
  controlsDisabled: boolean;
  onToggleExpand: () => void;
  onToggle: () => void;
  onRemove: () => void;
  onUpdateSettings: (settings: Record<string, unknown>) => void;
}

function PluginCard({ plugin, isExpanded, isForceEnabled, controlsDisabled, onToggleExpand, onToggle, onRemove, onUpdateSettings }: PluginCardProps) {
  const t = useTranslations('plugins.settings');
  const tThirdParty = useTranslations('third_party');
  const locale = useLocale();
  const isManaged = Boolean(plugin.managed);
  const awaiting = !isManaged && plugin.approvalStatus === 'pending';
  const denied = !isManaged && plugin.approvalStatus === 'denied';
  const errorText = plugin.error
    ? plugin.error === PLUGIN_REFUSED_ERROR ? tThirdParty('plugin_refused')
      : ERROR_CODES.has(plugin.error) ? t(`error_${plugin.error.replace(/-/g, '_')}`) : plugin.error
    : null;

  return (
    <Card data-search-label={plugin.name}>
      <Collapsible open={isExpanded} onOpenChange={onToggleExpand}>
      <div className="flex items-center gap-3 p-3">
        <CollapsibleTrigger className="min-w-0 flex-1 text-start">
          <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <Text weight="medium" truncate>{plugin.name}</Text>
            {/* The switch says on or off; only a problem gets a word of its own. */}
            {plugin.status === 'error' && <Badge variant="destructive">{t('status_error')}</Badge>}
            {isForceEnabled && (
              <Badge variant="warning">
                <Lock className="xs-ic" aria-hidden="true" /> {t('badge_forced')}
              </Badge>
            )}
            <Badge variant={isManaged ? 'info' : 'secondary'}>
              {isManaged && <Server className="xs-ic" aria-hidden="true" />} {isManaged ? t('badge_managed') : t('badge_yours')}
            </Badge>
            {awaiting && <Badge variant="warning">{t('badge_awaiting')}</Badge>}
          </span>
          {plugin.description && (
            <Text as="span" size="xs" data-testid="plugin-description" className="mt-0.5 line-clamp-2 block">{plugin.description}</Text>
          )}
          <span className="mt-0.5 flex items-center gap-2">
            <Text size="xs" tone="muted" truncate>{plugin.author}</Text>
            <Text size="xs" tone="muted">v{plugin.version}</Text>
          </span>
        </CollapsibleTrigger>

        <div className="flex flex-shrink-0 items-center gap-2">
          <ToggleSwitch
            checked={plugin.enabled}
            onChange={onToggle}
            disabled={controlsDisabled || isForceEnabled || denied}
            ariaLabel={t('toggle_label', { name: plugin.name })}
          />
        </div>
      </div>

      <CollapsibleContent>
        <Separator />
        <div className="flex flex-col gap-3 p-3">
          {isForceEnabled && <Text as="p" size="xs" tone="warn">{t('forced_note')}</Text>}

          {errorText && <Banner variant="danger" textClassName="break-words">{errorText}</Banner>}

          <div>
            <Text as="span" size="xs" weight="medium" className="block">
              {isManaged ? t('permissions_managed') : t('permissions')}
            </Text>
            <div className="mt-1.5">
              <PluginPermissionList
                permissions={plugin.permissions}
                httpOrigins={plugin.httpOrigins}
                apiPostPaths={plugin.apiPostPaths}
                compact
              />
            </div>
          </div>

          {plugin.settingsSchema && Object.keys(plugin.settingsSchema).length > 0 && (
            <div>
              <Text as="span" size="xs" weight="medium" className="block">{t('settings')}</Text>
              {Object.entries(plugin.settingsSchema).map(([key, schema]) => (
                <PluginSettingField
                  key={key}
                  schema={schema}
                  translate={(text) => (plugin.locales ? lookup(plugin.locales, locale, text) ?? text : text)}
                  value={effectiveSettings(plugin)[key]}
                  onChange={(value) => onUpdateSettings({ [key]: value })}
                />
              ))}
            </div>
          )}

          {plugin.credentials && Object.values(plugin.credentials).some((c) => c.scope === 'user') && (
            <ConnectedAccounts pluginId={plugin.id} />
          )}

          {plugin.permissions.includes('email:forward') && <ForwardApprovals pluginId={plugin.id} />}

          {!isManaged && (
            <div className="flex justify-end">
              <Button variant="ghost" tone="danger" size="sm" onClick={onRemove} leadingIcon={<Trash2 />}>
                {t('remove')}
              </Button>
            </div>
          )}
        </div>
      </CollapsibleContent>
      </Collapsible>
    </Card>
  );
}

// ─── Connected accounts ──────────────────────────────────────

/** Accounts the user connected for this plugin through the secret proxy. */
function ConnectedAccounts({ pluginId }: { pluginId: string }) {
  const t = useTranslations('plugins.settings');
  const [accounts, setAccounts] = useState<ConnectedAccount[] | null>(null);

  useEffect(() => {
    let live = true;
    void listConnectedAccounts(pluginId).then((list) => { if (live) setAccounts(list); });
    return () => { live = false; };
  }, [pluginId]);

  if (!accounts || accounts.length === 0) return null;

  const disconnect = async (account: ConnectedAccount) => {
    if (await forgetCredentials(pluginId, account.credentialId)) {
      setAccounts((list) => (list ?? []).filter((a) => a.credentialId !== account.credentialId));
    } else {
      toast.error(t('disconnect_failed', { label: account.label }));
    }
  };

  return (
    <div className="space-y-1.5">
      <Text size="xs" weight="medium">{t('accounts_heading')}</Text>
      {accounts.map((account) => {
        const host = new URL(account.origin).host;
        return (
          <div key={account.credentialId} className="flex items-center justify-between gap-2">
            <Text size="xs" tone="muted" truncate className="min-w-0">
              {account.connected
                ? t('account_on', { label: account.username ? `${account.label} (${account.username})` : account.label, host })
                : t('account_waiting', { label: account.label, host })}
            </Text>
            <Button variant="ghost" size="sm" onClick={() => void disconnect(account)}>{t('disconnect')}</Button>
          </div>
        );
      })}
    </div>
  );
}

// ─── Forward addresses ───────────────────────────────────────

/** Addresses the user let this plugin forward mail to (api.email.forward). */
function ForwardApprovals({ pluginId }: { pluginId: string }) {
  const t = useTranslations('plugins.settings');
  const [addresses, setAddresses] = useState<string[]>([]);

  useEffect(() => {
    setAddresses(forwardApprovals(pluginId));
  }, [pluginId]);

  if (addresses.length === 0) return null;

  const remove = (address: string) => {
    revokeForwardApproval(pluginId, address);
    setAddresses(forwardApprovals(pluginId));
  };

  return (
    <div className="space-y-1.5">
      <Text size="xs" weight="medium">{t('forward_heading')}</Text>
      <Text as="p" size="xs" tone="muted">{t('forward_hint')}</Text>
      {addresses.map((address) => (
        <div key={address} className="flex items-center justify-between gap-2">
          <Text size="xs" tone="muted" truncate className="min-w-0">{address}</Text>
          <Button variant="ghost" size="sm" onClick={() => remove(address)} aria-label={t('forward_remove_label', { address })}>
            {t('forward_remove')}
          </Button>
        </div>
      ))}
    </div>
  );
}

// ─── Auto-generated Setting Field ────────────────────────────

interface PluginSettingFieldProps {
  schema: SettingFieldSchema;
  /**
   * A label, description or option that names a key in the plugin's own
   * translations (manifest `locales`) is shown translated; other text as is.
   */
  translate?: (text: string) => string;
  value: unknown;
  onChange: (value: unknown) => void;
}

/** A plugin's own setting, drawn as a settings row (SettingItem) with the library control for its type. */
function PluginSettingField({ schema: raw, value, onChange, translate = (text) => text }: PluginSettingFieldProps) {
  const schema = { ...raw, label: translate(raw.label), ...(raw.description ? { description: translate(raw.description) } : {}) };
  switch (schema.type) {
    case 'boolean':
      return (
        <SettingItem label={schema.label} description={schema.description}>
          <ToggleSwitch checked={value as boolean} onChange={(v) => onChange(v)} />
        </SettingItem>
      );

    case 'select':
      return (
        <SettingItem label={schema.label} description={schema.description}>
          <Select
            value={String(value)}
            onChange={(v) => onChange(v)}
            options={(Array.isArray(schema.options) ? schema.options : []).map((opt) => ({ value: opt, label: translate(opt) }))}
          />
        </SettingItem>
      );

    case 'string':
      return (
        <SettingItem wide label={schema.label} description={schema.description}>
          <Input type="text" value={String(value ?? '')} onChange={(e) => onChange(e.target.value)} />
        </SettingItem>
      );

    case 'number':
      return (
        <SettingItem label={schema.label} description={schema.description}>
          <Input
            type="number"
            value={Number(value ?? schema.default ?? 0)}
            min={schema.min}
            max={schema.max}
            onChange={(e) => onChange(Number(e.target.value))}
            className="w-20"
          />
        </SettingItem>
      );

    default:
      return null;
  }
}
