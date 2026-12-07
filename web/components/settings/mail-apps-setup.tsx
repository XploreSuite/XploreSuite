"use client";

import { useEffect, useId, useMemo, useState } from 'react';
import { useTranslations } from 'next-intl';
import { Check, Copy, Monitor } from '@/components/icons';
import { IconButton } from '@/components/ui/icon-button';
import { Card } from '@/components/ui/card';
import { Field } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { Spinner } from '@/components/ui/spinner';
import { Text } from '@/components/ui/text';
import { useAuthStore } from '@/stores/auth-store';
import { useIdentityStore } from '@/stores/identity-store';
import { fetchMailClientConfig, type MailClientConfig, type MailSocketSecurity } from '@/lib/mail-client-config';

/**
 * Settings > Security > "Use your mail in other apps": the user name, the
 * IMAP and SMTP servers with port and encryption, and the CalDAV and CardDAV
 * addresses, each with a Copy button. The values come from the mail server's
 * autoconfig document; when it has none, only the user name shows, with a
 * line saying so.
 */

function CopyRow({ label, value, detail }: { label: string; value: string; detail?: string }) {
  const t = useTranslations('uxs_wording.mail_apps');
  const tSecurity = useTranslations('settings.security');
  const id = useId();
  const [copied, setCopied] = useState(false);

  const copy = () => {
    void navigator.clipboard?.writeText(value).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    });
  };

  return (
    <div data-testid="mail-apps-row">
      <Field label={label} hint={detail}>
        <CopyInput
          id={id}
          value={value}
          copied={copied}
          onCopy={copy}
          copyLabel={t('copy_label', { name: label })}
          copiedLabel={tSecurity('email_client.copied')}
        />
      </Field>
    </div>
  );
}

/**
 * The read-only value with its Copy button in the library input's trail slot
 * (.xs-input-wrap, as PasswordInput), so the action reads as part of the
 * field. Field hands it the id and descriptions for the input.
 */
function CopyInput({ value, copied, onCopy, copyLabel, copiedLabel, ...inputProps }: {
  id?: string;
  'aria-describedby'?: string;
  value: string;
  copied: boolean;
  onCopy: () => void;
  copyLabel: string;
  copiedLabel: string;
}) {
  return (
    <div className="xs-input-wrap" data-has-trail="">
      <Input {...inputProps} type="text" readOnly dir="ltr" value={value} />
      <span data-slot="trail">
        <IconButton label={copyLabel} tone="muted" onClick={onCopy}>
          {copied ? <Check aria-hidden="true" /> : <Copy aria-hidden="true" />}
        </IconButton>
      </span>
      {/* The tick is not the only sign: "Copied" is read out too. */}
      <span className="xs-sr" role="status">{copied ? copiedLabel : ''}</span>
    </div>
  );
}

export function MailAppsSetup() {
  const t = useTranslations('uxs_wording.mail_apps');
  const tSecurity = useTranslations('settings.security');
  const client = useAuthStore((s) => s.client);
  const identities = useIdentityStore((s) => s.identities);

  const username = useMemo(() => client?.getUsername() || '', [client]);
  const serverUrl = useMemo(() => client?.getServerUrl() || '', [client]);
  // The autoconfig asks for an address; a bare login name takes the first identity's.
  const emailAddress = username.includes('@') ? username : (identities.find((i) => i.email)?.email ?? '');

  const [config, setConfig] = useState<MailClientConfig | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!serverUrl || !emailAddress) {
      setConfig(null);
      setLoading(false);
      return;
    }
    const controller = new AbortController();
    setLoading(true);
    void fetchMailClientConfig(serverUrl, emailAddress, fetch, controller.signal).then((result) => {
      if (controller.signal.aborted) return;
      setConfig(result);
      setLoading(false);
    });
    return () => controller.abort();
  }, [serverUrl, emailAddress]);

  const securityLabel = (security: MailSocketSecurity) => t(`security_${security}`);

  return (
    <div className="space-y-3">
      <div className="flex items-center gap-2">
        <Text tone="muted"><Monitor className="xs-ic" data-size="sm" aria-hidden="true" /></Text>
        <Text as="h4" size="sm" weight="medium" data-search-label={tSecurity('email_client.title')}>
          {tSecurity('email_client.title')}
        </Text>
      </div>
      <Text as="p" size="xs" tone="muted">{tSecurity('email_client.description')}</Text>
      <Card ground="sunken" className="p-3 space-y-3">
        <CopyRow label={tSecurity('email_client.jmap_username_label')} value={config?.username || username} />
        {config?.imap && (
          <CopyRow
            label={t('imap')}
            value={config.imap.hostname}
            detail={t('port_security', { port: config.imap.port, security: securityLabel(config.imap.security) })}
          />
        )}
        {config?.smtp && (
          <CopyRow
            label={t('smtp')}
            value={config.smtp.hostname}
            detail={t('port_security', { port: config.smtp.port, security: securityLabel(config.smtp.security) })}
          />
        )}
        {config?.caldav && <CopyRow label={t('caldav')} value={config.caldav} />}
        {config?.carddav && <CopyRow label={t('carddav')} value={config.carddav} />}
        {loading ? (
          <Text as="p" size="xs" tone="muted" role="status" className="flex items-center gap-1.5">
            <Spinner size="sm" />
            {t('loading')}
          </Text>
        ) : !config ? (
          <Text as="p" size="xs" tone="muted" data-testid="mail-apps-not-found">{t('not_found')}</Text>
        ) : null}
        <Text as="p" size="xs" tone="muted" className="pt-1">{tSecurity('email_client.password_instructions')}</Text>
      </Card>
    </div>
  );
}
