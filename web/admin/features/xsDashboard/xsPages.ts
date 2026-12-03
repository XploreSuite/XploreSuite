/*
 * SPDX-FileCopyrightText: 2026 XploreSuite contributors
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// Route pages of the XploreSuite Dashboard and Live tracing, registered in
// src/extensions/pages.ts. The gate permission hides the sidebar link and redirects away from
// the route for users without it (src/lib/layout.ts); the server enforces the same permission.

import { lazyPage } from '@admin/extensions/lazyPage';
import type { PageOverride } from '@admin/extensions/types';

export const XS_DASHBOARD_VIEW = 'CustomComponent/XsDashboard';
export const XS_TRACING_VIEW = 'CustomComponent/XsLiveTracing';

export const XS_PAGES: readonly PageOverride[] = [
  {
    match: { customComponent: 'XsDashboard' },
    component: lazyPage(
      () => import('@admin/features/xsDashboard/DashboardPage'),
      (m) => m.DashboardPage,
    ),
    gate: { permission: 'sysMetricsGet' },
  },
  {
    match: { customComponent: 'XsLiveTracing' },
    component: lazyPage(
      () => import('@admin/features/xsTracing/LiveTracingPage'),
      (m) => m.LiveTracingPage,
    ),
    gate: { permission: 'sysTracerGet' },
  },
];
