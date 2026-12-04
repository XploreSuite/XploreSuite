'use client';

import { useId, type KeyboardEvent } from 'react';
import { useTranslations } from 'next-intl';
import { ShieldAlert } from '@/components/icons';
import { Button } from '@/components/ui/button';
import { DialogPanel } from '@/components/ui/dialog';
import { Spinner } from '@/components/ui/spinner';
import { useFocusTrap } from '@/hooks/use-focus-trap';
import { reportEmailsAsPhishing, undoPhishingReports, type PhishingReportOutcome } from '@/lib/phishing-report-flow';
import { usePhishingReportStore } from '@/stores/phishing-report-store';
import { toast } from '@/stores/toast-store';
import { ModalWindow } from '@/components/ui/dialog-surface';

/**
 * "Report phishing?" with the address the report goes to, then the
 * reports, one per message, and a toast with Undo. Mounted once in the app
 * layout; every menu asks through usePhishingReportStore.
 */
export function PhishingReportHost() {
  const t = useTranslations('phishing_report');
  const pending = usePhishingReportStore((s) => s.pending);
  const busy = usePhishingReportStore((s) => s.busy);
  const id = useId();
  const dialogRef = useFocusTrap({ isActive: !!pending, restoreFocus: false });

  const cancel = () => {
    if (!busy) usePhishingReportStore.getState().close();
  };

  const showOutcome = (outcome: PhishingReportOutcome) => {
    const { reported, failed, notMoved, moved } = outcome;
    const address = outcome.addresses.join(', ');
    if (reported.length > 0) {
      const undo = moved.length > 0
        ? {
            label: t('undo'),
            onClick: () => {
              void undoPhishingReports(outcome).then((back) => {
                if (back > 0) toast.info(t('undone', { count: back }));
                else toast.error(t('undo_failed'));
              });
            },
          }
        : undefined;
      if (notMoved.length > 0) {
        toast.warning(t('not_moved', { address, count: notMoved.length }), { action: undo });
      } else {
        toast.success(t('done', { address, count: reported.length }), { action: undo });
      }
    }
    if (failed.length > 0) {
      toast.error(t('failed', { count: failed.length }), {
        message: failed.map((email) => email.subject || t('no_subject')).join(', '),
      });
    }
  };

  const confirm = async () => {
    const state = usePhishingReportStore.getState();
    if (!state.pending || state.busy) return;
    state.setBusy(true);
    let outcome: PhishingReportOutcome | null = null;
    try {
      outcome = await reportEmailsAsPhishing(state.pending.emails);
    } catch {
      outcome = null;
    }
    const emails = state.pending.emails;
    usePhishingReportStore.getState().close();
    if (outcome) showOutcome(outcome);
    else toast.error(t('failed', { count: emails.length }));
  };

  // Keys stay in the dialog (Escape must not close the message behind it,
  // j/k must not move the list); Enter and Space press the focused button.
  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    e.stopPropagation();
    if (e.key === 'Escape') {
      e.preventDefault();
      cancel();
      return;
    }
    if ((e.key === 'Enter' || e.key === ' ') && (e.target as HTMLElement).tagName === 'BUTTON') {
      e.preventDefault();
      (e.target as HTMLButtonElement).click();
    }
  };

  if (!pending) return null;
  const count = pending.emails.length;

  return (
    <ModalWindow title={t('confirm_title')} onClose={cancel}>
      <div
        data-modal-backdrop="" className="xs-scrim fixed inset-0 z-[100000] flex items-center justify-center p-4"
        onMouseDown={(e) => {
          if (e.target === e.currentTarget) cancel();
        }}
        onKeyDown={onKeyDown}
      >
        <DialogPanel
          ref={dialogRef}
          role="alertdialog"
          titleId={`${id}-title`}
          descriptionId={`${id}-message`}
          testId="phishing-report-dialog"
          showClose={false}
          icon={(
            <span className="xs-dialog-mark" data-tone="danger" aria-hidden="true">
              <ShieldAlert />
            </span>
          )}
          title={t('confirm_title')}
          description={<span className="[overflow-wrap:anywhere]">{t('confirm_message', { address: pending.addresses.join(', '), count })}</span>}
          footer={(
            <>
              <Button variant="outline" onClick={cancel} disabled={busy} data-testid="phishing-report-cancel">
                {t('cancel')}
              </Button>
              <Button variant="destructive" onClick={() => void confirm()} disabled={busy} aria-busy={busy || undefined} data-testid="phishing-report-confirm"
                leadingIcon={busy ? <Spinner size="sm" tone="current" /> : undefined}>
                {busy ? t('sending') : t('confirm')}
              </Button>
            </>
          )}
        />
      </div>
    </ModalWindow>
  );
}
