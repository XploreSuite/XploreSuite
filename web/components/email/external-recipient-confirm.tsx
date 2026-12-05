'use client';

import { useEffect, useId, type KeyboardEvent } from 'react';
import { useTranslations } from 'next-intl';
import { Building } from '@/components/icons';
import { Button } from '@/components/ui/button';
import { useFocusTrap } from '@/hooks/use-focus-trap';
import { registerExternalRecipientCheck } from '@/lib/outgoing/external-recipients';
import { useExternalRecipientConfirmStore } from '@/stores/external-recipient-confirm-store';
import { ModalWindow } from '@/components/ui/dialog-surface';
import { DialogPanel } from '@/components/ui/dialog';
import { Card } from '@/components/ui/card';
import { Text } from '@/components/ui/text';
import { BreakableAddress } from '@/components/ui/breakable-address';

/**
 * "Send outside your organisation?", asked once per send with every
 * external recipient listed. Mounted once in the app layout; while it is
 * mounted the pre-send check is registered, so the composer and quick reply
 * both ask through it. Sits above the composer like the plugin dialogs.
 */
export function ExternalRecipientConfirmHost() {
  const t = useTranslations('external_mail');
  const pending = useExternalRecipientConfirmStore((s) => s.pending);
  const answer = useExternalRecipientConfirmStore((s) => s.answer);
  const id = useId();

  useEffect(() => registerExternalRecipientCheck(), []);

  // A send can't be waiting on a dialog that is gone.
  useEffect(() => () => useExternalRecipientConfirmStore.getState().cancelAll(), []);

  // Escape is handled below with the other keys, not by the trap: one key, one answer.
  const dialogRef = useFocusTrap({ isActive: !!pending, restoreFocus: true });

  // Keys stay in the dialog: Escape must not also close the message behind
  // it, j/k must not move the list, Enter must not open a message. Enter and
  // Space press the focused button here, whatever a page listener did.
  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    e.stopPropagation();
    if (e.key === 'Escape') {
      e.preventDefault();
      answer(false);
      return;
    }
    if ((e.key === 'Enter' || e.key === ' ') && (e.target as HTMLElement).tagName === 'BUTTON') {
      e.preventDefault();
      (e.target as HTMLButtonElement).click();
    }
  };

  if (!pending) return null;
  const { recipients } = pending;
  const field = { to: t('field_to'), cc: t('field_cc'), bcc: t('field_bcc') };

  return (
    <ModalWindow>
      <div
        data-modal-backdrop=""
        data-external-recipient-confirm=""
        className="xs-scrim fixed inset-0 z-[100000] flex items-center justify-center p-4"
        onMouseDown={(e) => {
          if (e.target === e.currentTarget) answer(false);
        }}
        onKeyDown={onKeyDown}
      >
        <DialogPanel
          ref={dialogRef}
          role="alertdialog"
          size="md"
          showClose={false}
          title={t('confirm_title')}
          description={t('confirm_message', { count: recipients.length })}
          titleId={`${id}-title`}
          descriptionId={`${id}-message`}
          className="max-h-[90vh]"
          icon={
            <span className="xs-dialog-mark" data-tone="warning">
              <Building className="xs-ic" aria-hidden="true" />
            </span>
          }
          footer={
            <>
              {/* Back comes first, so the focus trap puts the focus on it: sending outside takes a deliberate click. */}
              <Button variant="secondary" onClick={() => answer(false)} data-external-recipient-back="">
                {t('back')}
              </Button>
              <Button onClick={() => answer(true)} data-external-recipient-send="">
                {t('send_anyway')}
              </Button>
            </>
          }
        >
          <Card ground="sunken" className="mt-3 min-h-0 overflow-y-auto p-2">
            <ul className="space-y-1" data-external-recipients="">
              {recipients.map((recipient) => (
                <li key={recipient.address} className="flex items-baseline gap-2">
                  <Text size="xs" tone="muted" className="w-8 flex-shrink-0">{field[recipient.field]}</Text>
                  <Text size="sm" className="min-w-0 [overflow-wrap:break-word]"><BreakableAddress text={recipient.address} /></Text>
                </li>
              ))}
            </ul>
          </Card>
        </DialogPanel>
      </div>
    </ModalWindow>
  );
}
