// SPDX-License-Identifier: AGPL-3.0-only
//
// XploreSuite: the /setup route. The first-run wizard of the console
// (components/bootstrap), shown on its own page: while the server waits to be
// set up it shows the wizard, once it is set up it goes on to the console.
// The console shows the same wizard in place when it finds the server in
// that state (pages/AdminPanel.tsx); both use lib/setupRoute.ts.
'use client';

import { Suspense, lazy, useEffect, useMemo } from 'react';
import { useTranslation } from '@admin/i18n';
import { useSessionInit } from '@admin/data/session';
import { useSchemaStore } from '@admin/stores/schemaStore';
import { useCanAccess, usePermissionCheckers } from '@admin/hooks/usePermissions';
import { visibleLayouts } from '@admin/lib/layout';
import { decideSetup } from '@admin/lib/setupRoute';
import { errorMessage } from '@admin/lib/jmapErrors';
import { isAccessDenied } from '@admin/lib/accessDenied';
import { LoadingFallback } from '@admin/components/common/LoadingFallback';
import { ErrorBoundary } from '@admin/components/layout/ErrorBoundary';
import { Button } from '@admin/components/ui/button';
import { signOutOfWeb } from '@/lib/admin-bridge/web-session';

const BootstrapWizard = lazy(() =>
  import('@admin/components/bootstrap/BootstrapWizard').then((m) => ({ default: m.BootstrapWizard })),
);

export default function SetupPanel({ consoleHref }: { consoleHref: string }) {
  const { t } = useTranslation();
  const init = useSessionInit();
  const schema = useSchemaStore((s) => s.schema);
  const canViewBootstrap = useCanAccess('x:Bootstrap');
  const { canGet, hasPermission } = usePermissionCheckers();

  const decision = useMemo(
    () =>
      decideSetup({
        schemaLoaded: init.isSuccess && !!schema,
        canViewBootstrap,
        visibleLayoutCount: schema ? visibleLayouts(schema, canGet, hasPermission).length : 0,
      }),
    [init.isSuccess, schema, canViewBootstrap, canGet, hasPermission],
  );

  useEffect(() => {
    // Already set up: nothing to do here, on to the console.
    if (decision === 'console') window.location.replace(consoleHref);
  }, [decision, consoleHref]);

  if (init.isError) {
    const denied = isAccessDenied(init.error);
    return (
      <div className="flex min-h-[60vh] items-center justify-center px-4">
        <div role="alert" className="tile w-full max-w-md px-8 py-10 text-center">
          <h1 className="page-title">
            {denied
              ? t('xs.cannotAdminister', 'Your account cannot administer this server.')
              : t('errors.loadSchemaFailed')}
          </h1>
          {!denied && <p className="mt-2 text-muted-foreground">{errorMessage(init.error)}</p>}
          {denied ? (
            <Button className="mt-6" onClick={() => void signOutOfWeb()}>
              {t('xs.signInAsOther', 'Sign in as another user')}
            </Button>
          ) : (
            <Button className="mt-6" onClick={() => void init.refetch()} disabled={init.isFetching}>
              {t('common.retry', 'Retry')}
            </Button>
          )}
        </div>
      </div>
    );
  }

  if (decision !== 'wizard') return <LoadingFallback fullScreen />;

  return (
    <ErrorBoundary>
      <Suspense fallback={<LoadingFallback fullScreen />}>
        <BootstrapWizard />
      </Suspense>
    </ErrorBoundary>
  );
}
