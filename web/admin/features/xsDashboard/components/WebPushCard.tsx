/*
 * SPDX-FileCopyrightText: 2026 XploreSuite contributors
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { useId } from 'react';
import { useTranslation } from '@admin/i18n';
import { BellRinging } from '@/components/icons';
import { CopyButton } from '@admin/components/common/CopyButton';
import { XS_NS } from '../xsI18n';
import type { OpsInfo } from '../types';

export function WebPushCard({ webPush }: { webPush: OpsInfo['webPush'] | undefined }) {
  const { t } = useTranslation(XS_NS);
  const headingId = useId();
  const key = webPush?.vapidPublicKey?.trim() || null;
  const enabled = !!webPush?.enabled && !!key;

  return (
    <section aria-labelledby={headingId} className="tile space-y-2 p-4">
      <h3 id={headingId} className="section-title flex items-center gap-2">
        <BellRinging aria-hidden="true" className="size-4 text-muted-foreground" />
        {t('xsDash.webPush.title')}
      </h3>
      <p className="text-sm text-muted-foreground">
        {enabled ? t('xsDash.webPush.enabled') : t('xsDash.webPush.disabled')}
      </p>
      {key && (
        <div className="flex items-center gap-2">
          <code
            className="min-w-0 flex-1 truncate rounded-lg bg-muted px-2.5 py-1.5 font-mono text-xs"
            title={key}
            aria-label={t('xsDash.webPush.keyLabel')}
          >
            {key}
          </code>
          <CopyButton value={key} label={t('xsDash.webPush.keyLabel')} size="icon-sm" />
        </div>
      )}
    </section>
  );
}
