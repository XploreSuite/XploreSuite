'use client';

import { useState } from 'react';
import { MailCheck, CheckCircle, X } from '@/components/icons';
import { useTranslations } from 'next-intl';
import { Button } from '@/components/ui/button';
import { ReaderNotice } from '@/components/ui/reader';
import { Spinner } from '@/components/ui/spinner';
import { Text } from '@/components/ui/text';

interface ReadReceiptBannerProps {
  /** Address that requested the receipt (Disposition-Notification-To). */
  requestedBy: string;
  /** Sends the MDN. Should resolve when the receipt has been submitted. */
  onSend: () => Promise<void>;
  /** Suppresses the request without sending (sets $MDNSent server-side). */
  onIgnore: () => void;
}

export function ReadReceiptBanner({ requestedBy, onSend, onIgnore }: ReadReceiptBannerProps) {
  const t = useTranslations('email_viewer.read_receipt');
  const [state, setState] = useState<'idle' | 'sending' | 'sent'>('idle');

  // One notice of the reader's notice strip, as the "External Content" one:
  // the library's ReaderNotice (round tinted tile, label, message, actions).
  if (state === 'sent') {
    return <ReaderNotice tone="ok" icon={<CheckCircle />} title={t('sent')} className="items-center" />;
  }

  return (
    <ReaderNotice
      tone="info"
      icon={<MailCheck />}
      label="Read receipt"
      title={t('prompt')}
      description={
        <span className="break-all">
          Requested by <Text tone="default">{requestedBy}</Text>
        </span>
      }
      actions={
        <>
          <Button
            variant="secondary"
            size="sm"
            onClick={async () => {
              setState('sending');
              try {
                await onSend();
                setState('sent');
              } catch {
                setState('idle');
              }
            }}
            disabled={state === 'sending'}
            leadingIcon={state === 'sending' ? <Spinner size="sm" tone="current" /> : <MailCheck className="xs-ic" />}
          >
            {t('send')}
          </Button>
          <Button variant="secondary" size="sm" onClick={onIgnore} leadingIcon={<X className="xs-ic" />}>
            {t('ignore')}
          </Button>
        </>
      }
    />
  );
}
