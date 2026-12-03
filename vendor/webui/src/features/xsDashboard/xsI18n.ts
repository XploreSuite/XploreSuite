/*
 * SPDX-FileCopyrightText: 2026 XploreSuite contributors
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// Strings of the XploreSuite dashboard and live tracing pages live in their own i18next namespace
// ("xs"), so the upstream en.json (and its generated brand copy) stays untouched.

import i18n from '@/i18n';
import en from './xs.en.json';

export const XS_NS = 'xs';

if (!i18n.hasResourceBundle('en', XS_NS)) {
  i18n.addResourceBundle('en', XS_NS, en, true, false);
}
