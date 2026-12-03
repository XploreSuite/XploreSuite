/*
 * SPDX-FileCopyrightText: 2026 XploreSuite contributors
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// Adds the XploreSuite Dashboard and Live tracing links to the server's admin navigation layout
// (/api/schema), which does not list them. Called once when the session schema is loaded
// (src/data/session.ts). The links are client-side routes (src/features/xsDashboard/xsPages.ts),
// shown only to users with the gate permission.

import i18n from '@admin/i18n';
import type { Layout, LayoutItem, LayoutSubItem, Schema } from '@admin/types/schema';
import { XS_NS } from './xsI18n';
import { XS_DASHBOARD_VIEW, XS_TRACING_VIEW } from './xsPages';

const LIVE_DELIVERY_VIEW = 'CustomComponent/LiveDelivery';
const LOGS_VIEW = 'x:Log';

function subItemsContain(items: readonly LayoutSubItem[], viewName: string): boolean {
  return items.some((item) =>
    item.type === 'link' ? item.viewName === viewName : subItemsContain(item.items, viewName),
  );
}

function layoutContains(layout: Layout, viewName: string): boolean {
  return layout.items.some((item) =>
    'link' in item ? item.link.viewName === viewName : subItemsContain(item.container.items, viewName),
  );
}

/** Inserts `link` right after `anchor` in the first container that holds it; false if none does. */
function insertAfter(items: LayoutItem[], anchor: string, link: LayoutSubItem): LayoutItem[] | null {
  for (let i = 0; i < items.length; i++) {
    const item = items[i];
    if (!('container' in item)) continue;
    const at = item.container.items.findIndex((sub) => sub.type === 'link' && sub.viewName === anchor);
    if (at < 0) continue;
    const children = [...item.container.items];
    children.splice(at + 1, 0, link);
    const next = [...items];
    next[i] = { container: { ...item.container, items: children } };
    return next;
  }
  return null;
}

function addLinks(layout: Layout): Layout {
  let items = [...layout.items];
  if (!layoutContains(layout, XS_DASHBOARD_VIEW)) {
    items.unshift({
      link: {
        name: i18n.t('xsNav.dashboard', { ns: XS_NS }),
        icon: 'layout-dashboard',
        viewName: XS_DASHBOARD_VIEW,
      },
    });
  }
  if (!layoutContains(layout, XS_TRACING_VIEW)) {
    const tracing: LayoutSubItem = {
      type: 'link',
      name: i18n.t('xsNav.liveTracing', { ns: XS_NS }),
      viewName: XS_TRACING_VIEW,
    };
    // Next to the server's logs (Observability), else next to Live Delivery, else at the end.
    items = insertAfter(items, LOGS_VIEW, tracing) ??
      insertAfter(items, LIVE_DELIVERY_VIEW, tracing) ?? [
        ...items,
        { link: { name: tracing.name, icon: 'chart-line', viewName: XS_TRACING_VIEW } },
      ];
  }
  return { ...layout, items };
}

/** The schema with the XploreSuite links added to the admin (management) layout. */
export function withXsNavigation(schema: Schema): Schema {
  const index = schema.layouts.findIndex(
    (layout) => layoutContains(layout, LIVE_DELIVERY_VIEW) || layoutContains(layout, LOGS_VIEW),
  );
  if (index < 0) return schema;
  const layouts = [...schema.layouts];
  layouts[index] = addLinks(layouts[index]);
  return { ...schema, layouts };
}
