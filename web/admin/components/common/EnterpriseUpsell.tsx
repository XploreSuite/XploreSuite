/*
 * SPDX-FileCopyrightText: 2020 Stalwart Labs LLC <hello@stalw.art>
 *
 * SPDX-License-Identifier: AGPL-3.0-only OR LicenseRef-SEL
 */

import { useTranslation } from '@admin/i18n';
import { Sparkles } from '@/components/icons';
// XploreSuite: the web app's one dialog shell.
import { Dialog } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';

interface EnterpriseUpsellProps {
  open: boolean;
  onClose: () => void;
}

export function EnterpriseUpsell({ open, onClose }: EnterpriseUpsellProps) {
  const { t } = useTranslation();

  return (
    <Dialog
      isOpen={open}
      onClose={onClose}
      title={t('enterprise.trialTitle')}
      description={t('enterprise.trialDescription')}
      icon={
        <span
          className="grid size-11 shrink-0 place-items-center rounded-(--xs-r-card) bg-highlight text-highlight-foreground"
          aria-hidden="true"
        >
          <Sparkles className="h-5 w-5" />
        </span>
      }
      footer={
        <>
          <a
            href="https://stalw.art/compare#why-isnt-feature-x-open-source"
            target="_blank"
            rel="noopener noreferrer"
            className="me-auto text-xs font-medium text-muted-foreground underline-offset-4 hover:text-brand-text hover:underline"
          >
            {t('enterprise.whyNotFree')}
          </a>
          <Button variant="outline" onClick={onClose}>
            {t('common.close')}
          </Button>
          <Button asChild>
            <a href="https://license.stalw.art/trial" target="_blank" rel="noopener noreferrer">
              {t('enterprise.trialButton')}
            </a>
          </Button>
        </>
      }
    />
  );
}
