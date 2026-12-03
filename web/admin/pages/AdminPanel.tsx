/*
 * SPDX-FileCopyrightText: 2020 Stalwart Labs LLC <hello@stalw.art>
 *
 * SPDX-License-Identifier: AGPL-3.0-only OR LicenseRef-SEL
 */

import { lazy, Suspense, useEffect, useMemo } from 'react';
import { useParams, useNavigate } from '@admin/lib/router';
import { useTranslation } from '@admin/i18n';
import { useAuthStore } from '@admin/stores/authStore';
import { useSchemaStore } from '@admin/stores/schemaStore';
import { useAccountStore } from '@admin/stores/accountStore';
import { useUIStore } from '@admin/stores/uiStore';
import { useSessionInit } from '@admin/data/session';
import { errorMessage } from '@admin/lib/jmapErrors';
import { TopBar } from '@admin/components/layout/TopBar';
import { Sidebar } from '@admin/components/layout/Sidebar';
import { MainContent } from '@admin/components/layout/MainContent';
import { ErrorBoundary } from '@admin/components/layout/ErrorBoundary';
import { LoadingFallback } from '@admin/components/common/LoadingFallback';
import {
  findFirstAccessibleLinkInLayout,
  findFirstVisibleLinkInLayout,
  isLinkAccessible,
  layoutContainsLink,
  visibleLayouts,
} from '@admin/lib/layout';
import { useCanAccess, usePermissionCheckers } from '@admin/hooks/usePermissions';
import { useDocumentTitle } from '@admin/hooks/useDocumentTitle';
import { friendlyName } from '@admin/hooks/useGlobalSearch';
import { rememberLastVisited, sectionLandingLink } from '@admin/lib/lastVisited';
import { parseAdminRoute } from '@admin/lib/adminRoute';
import { resolveObject } from '@admin/lib/schemaResolver';
import { Button } from '@admin/components/ui/button';
import { isAccessDenied } from '@admin/lib/accessDenied';
import { decideSetup } from '@admin/lib/setupRoute';
import { signOutOfWeb } from '@/lib/admin-bridge/web-session';

const BootstrapWizard = lazy(() =>
  import('@admin/components/bootstrap/BootstrapWizard').then((m) => ({ default: m.BootstrapWizard })),
);

export default function AdminPanel() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { section, '*': splat } = useParams<{
    section?: string;
    '*'?: string;
  }>();

  const schema = useSchemaStore((s) => s.schema);

  const { viewName, id } = parseAdminRoute(splat, (name) => !!schema && resolveObject(schema, name) !== null);

  const edition = useAccountStore((s) => s.edition);
  const activeAccountId = useAuthStore((s) => s.activeAccountId);
  const setActiveSection = useUIStore((s) => s.setActiveSection);
  const sidebarOpen = useUIStore((s) => s.sidebarOpen);
  const canViewBootstrap = useCanAccess('x:Bootstrap');
  const { canGet, hasPermission: hasPerm } = usePermissionCheckers();

  const init = useSessionInit();

  const searchIndex = useSchemaStore((s) => s.searchIndex);
  const pageTitle = useMemo(() => {
    if (!section) return t('dashboard.title', 'Dashboard');
    if (!viewName) return section;
    let label: string | undefined;
    if (label === undefined) {
      for (const entry of searchIndex) {
        if (entry.type !== 'link' || entry.viewName !== viewName) continue;
        if (entry.section === section) {
          label = entry.text;
          break;
        }
        label ??= entry.text;
      }
    }
    const name = label ?? friendlyName(viewName);
    const title = id === 'new' ? t('form.createTitle', 'Create {{name}}', { name }) : name;
    return `${title} · ${section}`;
  }, [section, viewName, id, searchIndex, schema, t]);

  useDocumentTitle(pageTitle);

  // XploreSuite: the rule lives in lib/setupRoute.ts, shared with the /setup route.
  const isBootstrapMode = useMemo(
    () =>
      decideSetup({
        schemaLoaded: !!schema,
        canViewBootstrap,
        visibleLayoutCount: schema ? visibleLayouts(schema, canGet, hasPerm).length : 0,
      }) === 'wizard',
    [schema, canViewBootstrap, canGet, hasPerm],
  );

  useEffect(() => {
    if (!init.isSuccess || !schema) return;
    if (isBootstrapMode) return;
    const layouts = visibleLayouts(schema, canGet, hasPerm);
    const pickDefault = (): { layoutName: string; link: string | null } | null => {
      for (const layout of layouts) {
        const link = findFirstAccessibleLinkInLayout(schema, layout, edition, canGet, hasPerm);
        if (link) return { layoutName: layout.name, link };
      }
      if (layouts[0]) {
        return {
          layoutName: layouts[0].name,
          link: findFirstVisibleLinkInLayout(schema, layouts[0], canGet, hasPerm),
        };
      }
      return null;
    };

    const redirectTo = (layoutName: string, link: string | null) => {
      setActiveSection(layoutName);
      if (link) navigate(`/${layoutName}/${link}`, { replace: true });
    };

    if (section && viewName && !isLinkAccessible(schema, viewName, edition, canGet, hasPerm)) {
      const fallback = pickDefault();
      if (fallback && (fallback.layoutName !== section || fallback.link !== viewName)) {
        redirectTo(fallback.layoutName, fallback.link);
        return;
      }
    }

    if (section && viewName) {
      const ownLayout = layouts.find((l) => l.name.toLowerCase() === section.toLowerCase());
      setActiveSection(ownLayout?.name ?? layouts[0]?.name ?? section);
      if (ownLayout && layoutContainsLink(ownLayout, viewName)) rememberLastVisited(ownLayout.name, viewName);
      return;
    }

    if (section) {
      const ownLayout = layouts.find((l) => l.name.toLowerCase() === section.toLowerCase());
      const ownLink = ownLayout ? sectionLandingLink(schema, ownLayout, edition, canGet, hasPerm) : null;
      if (ownLayout && ownLink) {
        redirectTo(ownLayout.name, ownLink);
      } else {
        const target = pickDefault();
        if (target) redirectTo(target.layoutName, target.link);
      }
      return;
    }

    const target = pickDefault();
    if (target) redirectTo(target.layoutName, target.link);
  }, [
    init.isSuccess,
    section,
    viewName,
    schema,
    setActiveSection,
    navigate,
    edition,
    canGet,
    hasPerm,
    isBootstrapMode,
  ]);

  if (init.isPending) {
    return <LoadingFallback fullScreen />;
  }

  if (init.isError) {
    // XploreSuite: a token the server refuses for the console (an account without
    // admin rights) gets its own message and a way to sign in as someone else.
    if (isAccessDenied(init.error)) {
      return (
        <div className="flex min-h-[60vh] items-center justify-center px-4">
          <div role="alert" className="tile w-full max-w-md px-8 py-10 text-center">
            <h1 className="page-title">{t('xs.cannotAdminister', 'Your account cannot administer this server.')}</h1>
            <p className="mt-2 text-muted-foreground">
              {t('xs.cannotAdministerHint', 'Sign in with an account that has administrator rights.')}
            </p>
            <Button className="mt-6" onClick={() => void signOutOfWeb()}>
              {t('xs.signInAsOther', 'Sign in as another user')}
            </Button>
          </div>
        </div>
      );
    }
    return (
      <div className="flex min-h-screen items-center justify-center">
        <div role="alert" className="text-center">
          <h1 className="page-title text-destructive">{t('errors.loadSchemaFailed')}</h1>
          <p className="mt-2 text-muted-foreground">{errorMessage(init.error)}</p>
          <Button className="mt-4" onClick={() => void init.refetch()} disabled={init.isFetching}>
            {t('common.retry', 'Retry')}
          </Button>
        </div>
      </div>
    );
  }

  if (!schema) return null;

  if (isBootstrapMode) {
    return (
      <ErrorBoundary>
        <Suspense fallback={<LoadingFallback fullScreen />}>
          <BootstrapWizard />
        </Suspense>
      </ErrorBoundary>
    );
  }

  return (
    // XploreSuite: the shared XploreSuite bar is the only top bar; the console's own
    // controls (TopBar) are the first row of its content.
    <div className="flex min-h-[calc(100dvh-var(--xs-bar-h,0px))] flex-col">
      <div className="flex flex-1">
        <Sidebar />
        <main
          className={`min-w-0 flex-1 px-3 pb-28 pt-2 transition-[margin] sm:px-5 ${sidebarOpen ? 'md:ml-[252px]' : ''}`}
        >
          <TopBar />
          <ErrorBoundary key={activeAccountId ?? 'none'}>
            <MainContent viewName={viewName} id={id} section={section} />
          </ErrorBoundary>
        </main>
      </div>
    </div>
  );
}
