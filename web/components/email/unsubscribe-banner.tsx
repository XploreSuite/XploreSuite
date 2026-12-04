'use client';

import { useState, useRef, useEffect } from 'react';
import { CheckCircle, AlertCircle } from '@/components/icons';
import { Button } from '@/components/ui/button';
import { PopoverPanel } from '@/components/ui/popover';
import { Text } from '@/components/ui/text';
import { useTranslations } from 'next-intl';
import { isValidUnsubscribeUrl, parseUnsubscribeMailto } from '@/lib/validation';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { useIsDesktop } from '@/hooks/use-media-query';
import { openExternalLink } from '@/lib/plugin-hook-result';

interface UnsubscribeBannerProps {
  listUnsubscribe: {
    http?: string;
    mailto?: string;
    preferred?: 'http' | 'mailto';
  };
  senderEmail: string;
  // Sends the unsubscribe message through the app's own account. This is a
  // webmail client - handing a mailto: URL to the OS mail handler goes
  // nowhere for most users.
  onSendMailtoUnsubscribe: (fields: { to: string[]; subject?: string; body?: string }) => Promise<void>;
  onDismiss: () => void;
}

export function UnsubscribeBanner({
  listUnsubscribe,
  senderEmail: _senderEmail,
  onSendMailtoUnsubscribe,
  onDismiss
}: UnsubscribeBannerProps) {
  const t = useTranslations();
  const [showConfirm, setShowConfirm] = useState(false);
  const [processing, setProcessing] = useState(false);
  const [success, setSuccess] = useState(false);
  const [error, setError] = useState(false);
  const popoverRef = useRef<HTMLDivElement>(null);
  const isDesktop = useIsDesktop();

  const unsubMethod = listUnsubscribe.preferred;
  const unsubUrl = unsubMethod === 'http'
    ? listUnsubscribe.http
    : listUnsubscribe.mailto;
  // The sender wrote this URL: the confirmation shows exactly what will be
  // sent, and where, before the user's account sends it.
  const mailtoFields = unsubMethod === 'mailto' && unsubUrl ? parseUnsubscribeMailto(unsubUrl) : null;
  const mailtoDetails = mailtoFields ? (
    <Text as="div" size="xs" tone="muted" className="mt-2 space-y-0.5 break-all">
      <Text as="div" weight="medium" tone="default">{mailtoFields.to[0]}</Text>
      {mailtoFields.subject && <div>{mailtoFields.subject}</div>}
      {mailtoFields.body && <div className="whitespace-pre-line line-clamp-4">{mailtoFields.body}</div>}
    </Text>
  ) : null;

  useEffect(() => {
    if (!showConfirm) return;
    const handleClickOutside = (e: MouseEvent) => {
      if (popoverRef.current && !popoverRef.current.contains(e.target as Node)) {
        setShowConfirm(false);
      }
    };
    // Use setTimeout to avoid the opening click triggering immediate close
    const timer = setTimeout(() => {
      document.addEventListener('mousedown', handleClickOutside);
    }, 0);
    return () => {
      clearTimeout(timer);
      document.removeEventListener('mousedown', handleClickOutside);
    };
  }, [showConfirm]);

  if (!unsubUrl || !unsubMethod || (unsubMethod === 'mailto' && !mailtoFields)) {
    return null;
  }

  const handleUnsubscribe = async () => {
    if (!isValidUnsubscribeUrl(unsubUrl)) {
      setError(true);
      setProcessing(false);
      setShowConfirm(false);
      return;
    }

    setProcessing(true);

    try {
      if (unsubMethod === 'http') {
        // Through the plugins' link check like any other link in the mail;
        // a check that stops it leaves the banner as it was.
        if (!(await openExternalLink({ href: unsubUrl, target: '_blank' }))) {
          setProcessing(false);
          setShowConfirm(false);
          return;
        }
        setSuccess(true);
        setProcessing(false);
        setShowConfirm(false);
        setTimeout(onDismiss, 3000);
      } else {
        // Send the unsubscribe message ourselves and only report success
        // once the server accepted it. The previous hidden-link click handed
        // the mailto: to the OS mail handler and claimed success even though
        // nothing was ever sent.
        if (!mailtoFields) {
          setError(true);
          setProcessing(false);
          setShowConfirm(false);
          return;
        }
        await onSendMailtoUnsubscribe(mailtoFields);

        setSuccess(true);
        setProcessing(false);
        setShowConfirm(false);
        setTimeout(onDismiss, 3000);
      }
    } catch (err) {
      console.error('Unsubscribe error:', err);
      setError(true);
      setProcessing(false);
      setShowConfirm(false);
    }
  };

  if (success) {
    return (
      <span className="inline-flex items-center gap-1 ms-1">
        <CheckCircle className="xs-ic" data-size="xs" data-tone="ok" />
        <Text size="xs" tone="ok">
          {t(unsubMethod === 'http'
            ? 'email_viewer.unsubscribe_banner.success_http'
            : 'email_viewer.unsubscribe_banner.success_mailto'
          )}
        </Text>
      </span>
    );
  }

  if (error) {
    return (
      <span className="inline-flex items-center gap-1 ms-1">
        <AlertCircle className="xs-ic" data-size="xs" data-tone="bad" />
        <Button variant="link" onClick={onDismiss}>
          <Text size="xs" tone="bad">{t('email_viewer.unsubscribe_banner.error')}</Text>
        </Button>
      </span>
    );
  }

  return (
    <>
      <span className="relative inline-flex items-center">
        <Text tone="subtle" className="mx-1" aria-hidden="true">·</Text>
        <Button variant="link" onClick={() => setShowConfirm(true)}>
          <Text size="xs">{t('email_viewer.unsubscribe_banner.button')}</Text>
        </Button>
        {/* Desktop popover */}
        {showConfirm && isDesktop && (
          <PopoverPanel
            ref={popoverRef}
            role="group"
            aria-label={t('email_viewer.unsubscribe_banner.confirm_title')}
            data-state="open"
            className="absolute top-full start-0 mt-1 z-50 w-auto min-w-[220px]"
          >
            <Text as="p" size="sm" tone="default" className="mb-2">
              {t('email_viewer.unsubscribe_banner.confirm_title')}
            </Text>
            {mailtoDetails && <div className="mb-2 max-w-[320px]">{mailtoDetails}</div>}
            <div className="flex items-center gap-2">
              <Button variant="danger" size="sm" onClick={handleUnsubscribe} loading={processing}>
                {t('email_viewer.unsubscribe_banner.confirm_button')}
              </Button>
              <Button variant="quiet" size="sm" onClick={() => setShowConfirm(false)}>
                {t('email_viewer.unsubscribe_banner.cancel')}
              </Button>
            </div>
          </PopoverPanel>
        )}
      </span>
      {/* Mobile/tablet: proper confirm dialog */}
      {!isDesktop && (
        <ConfirmDialog
          isOpen={showConfirm}
          onClose={() => setShowConfirm(false)}
          onConfirm={() => {
            setShowConfirm(false);
            handleUnsubscribe();
          }}
          title={t('email_viewer.unsubscribe_banner.confirm_title')}
          message={t(unsubMethod === 'http'
            ? 'email_viewer.unsubscribe_banner.confirm_message_http'
            : 'email_viewer.unsubscribe_banner.confirm_message_mailto'
          )}
          details={mailtoDetails}
          confirmText={t('email_viewer.unsubscribe_banner.confirm_button')}
          cancelText={t('email_viewer.unsubscribe_banner.cancel')}
          variant="destructive"
        />
      )}
    </>
  );
}
