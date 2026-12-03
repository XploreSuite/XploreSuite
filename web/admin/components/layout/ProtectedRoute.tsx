/*
 * SPDX-FileCopyrightText: 2020 Stalwart Labs LLC <hello@stalw.art>
 *
 * SPDX-License-Identifier: AGPL-3.0-only OR LicenseRef-SEL
 */

// XploreSuite: one sign-in for the whole product. The console has no login page
// of its own: without a web session it remembers the address (so sign-in comes
// back here, also from another mount such as /admin/) and goes to the web
// app's sign-in. A session signed in without a bearer token cannot reach the
// admin API; it gets a clear message and a way to sign in again.
'use client';

import { useEffect, useState, type ReactNode } from 'react';
import { useTranslation } from '@admin/i18n';
import { useAuthStore as useWebAuthStore, redirectToLogin, saveRedirectAfterLogin } from '@/stores/auth-store';
import { useAuthStore } from '@admin/stores/authStore';
import { signOutOfWeb } from '@/lib/admin-bridge/web-session';
import { LoadingFallback } from '@admin/components/common/LoadingFallback';
import { Button } from '@admin/components/ui/button';

/** What the gate shows for a web session state (pure, for tests). */
export type GateView = 'checking' | 'redirecting' | 'expired' | 'no-token' | 'ready';

export function gateView(input: {
  checked: boolean;
  isLoading: boolean;
  isAuthenticated: boolean;
  hasToken: boolean;
  sessionExpired: boolean;
}): GateView {
  if (!input.checked || input.isLoading) return 'checking';
  if (!input.isAuthenticated) return 'redirecting';
  if (input.sessionExpired) return 'expired';
  if (!input.hasToken) return 'no-token';
  return 'ready';
}

export function ProtectedRoute({ children }: { children: ReactNode }) {
  const { t } = useTranslation();
  const isAuthenticated = useWebAuthStore((s) => s.isAuthenticated);
  const isLoading = useWebAuthStore((s) => s.isLoading);
  const hasToken = useWebAuthStore((s) => !!s.accessToken);
  const checkAuth = useWebAuthStore((s) => s.checkAuth);
  const sessionExpired = useAuthStore((s) => s.sessionExpired);
  const [checked, setChecked] = useState(() => {
    const state = useWebAuthStore.getState();
    return state.isAuthenticated && !!state.client;
  });
  const [signingOut, setSigningOut] = useState(false);

  // Restore the session this page load (remembered sign-in), as every web surface does.
  useEffect(() => {
    if (checked) return;
    let cancelled = false;
    checkAuth()
      .catch(() => {
        /* the store records the failure; the gate then goes to sign-in */
      })
      .finally(() => {
        if (!cancelled) setChecked(true);
      });
    return () => {
      cancelled = true;
    };
  }, [checked, checkAuth]);

  const view = gateView({ checked, isLoading, isAuthenticated, hasToken, sessionExpired });

  useEffect(() => {
    if (view !== 'redirecting') return;
    saveRedirectAfterLogin();
    redirectToLogin();
  }, [view]);

  const signInAgain = () => {
    setSigningOut(true);
    saveRedirectAfterLogin();
    // Signing out of the web session sends every surface (this one too) to sign-in.
    void signOutOfWeb({ endProviderSession: false }).finally(() => {
      useAuthStore.getState().logout();
      redirectToLogin();
    });
  };

  if (view === 'checking' || view === 'redirecting') return <LoadingFallback fullScreen />;

  if (view === 'expired' || view === 'no-token') {
    return (
      <div className="flex min-h-[60vh] items-center justify-center px-4">
        <div role="alert" className="tile w-full max-w-md px-8 py-10 text-center">
          <h1 className="page-title">
            {view === 'expired'
              ? t('errors.sessionExpired', 'Your session has expired. Please sign in again.')
              : t('xs.adminNeedsToken', 'This sign-in cannot open the admin console.')}
          </h1>
          {view === 'no-token' && (
            <p className="mt-2 text-muted-foreground">
              {t('xs.adminNeedsTokenHint', 'Sign in again with your account to manage the server.')}
            </p>
          )}
          <Button className="mt-6" onClick={signInAgain} disabled={signingOut} aria-busy={signingOut}>
            {t('xs.signInAgain', 'Sign in again')}
          </Button>
        </div>
      </div>
    );
  }

  return <>{children}</>;
}
