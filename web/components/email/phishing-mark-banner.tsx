'use client';

import { useTranslations } from 'next-intl';
import { Fish } from '@/components/icons';
import { Banner } from '@/components/ui/banner';

/** "You reported this message as phishing. Its links are turned off." above a message with $phishing. */
export function PhishingMarkBanner({ className }: { className?: string }) {
  const t = useTranslations('phishing_report');
  return (
    <Banner
      variant="danger"
      role="note"
      icon={<Fish className="xs-ic" aria-hidden="true" />}
      data-testid="phishing-mark-banner"
      data-plugin-list-avoid=""
      className={className}
    >
      {t('banner')}
    </Banner>
  );
}
