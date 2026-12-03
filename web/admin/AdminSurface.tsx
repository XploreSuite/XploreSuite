// SPDX-License-Identifier: AGPL-3.0-only
//
// XploreSuite: what the admin, account and setup routes render. The console is
// loaded in the browser only (no prerendered markup of it): the static export
// holds this loading state, and the console takes over once its chunk is in.
'use client';

import dynamic from 'next/dynamic';
import { Loader2 } from '@/components/icons';
import type { AdminMode } from '@admin/lib/adminBase';

function Loading() {
  return (
    <div className="flex min-h-[calc(100dvh-var(--xs-bar-h,0px))] items-center justify-center" aria-busy="true">
      <Loader2 className="h-7 w-7 animate-spin text-muted-foreground motion-reduce:animate-none" aria-hidden="true" />
    </div>
  );
}

const AdminApp = dynamic(() => import('@admin/AdminApp'), { ssr: false, loading: Loading });

export function AdminSurface({ mode, locale }: { mode: AdminMode; locale: string }) {
  return <AdminApp mode={mode} locale={locale} />;
}
