/*
 * SPDX-FileCopyrightText: 2026 XploreSuite contributors
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// Strings of the XploreSuite dashboard and live tracing pages are kept in their own source
// catalog, ./xs.en.json (top-level groups xsNav, xsCommon, xsDash, xsTrace), so upstream's
// i18n/en.json stays untouched. tools/apply-brand.py folds it into the console's one generated
// catalog (web/locales/en/admin.json, namespace "admin", as ICU), so these pages translate like
// the rest of the console. XS_NS is the name the call sites pass; the console's i18n accepts and
// ignores it (there is one namespace).

export const XS_NS = 'xs';
