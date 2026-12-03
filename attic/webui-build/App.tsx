/*
 * SPDX-FileCopyrightText: 2020 Stalwart Labs LLC <hello@stalw.art>
 *
 * SPDX-License-Identifier: AGPL-3.0-only OR LicenseRef-SEL
 */

import { Suspense } from 'react';
import { Outlet } from 'react-router-dom';
import { ErrorBoundary } from '@admin/components/layout/ErrorBoundary';
import { LoadingFallback } from '@admin/components/common/LoadingFallback';
import { Toaster } from '@admin/components/ui/toaster';
import { TooltipProvider } from '@admin/components/ui/tooltip';

export default function App() {
  return (
    <ErrorBoundary>
      <TooltipProvider>
        <Suspense fallback={<LoadingFallback fullScreen />}>
          <Outlet />
        </Suspense>
        <Toaster />
      </TooltipProvider>
    </ErrorBoundary>
  );
}
