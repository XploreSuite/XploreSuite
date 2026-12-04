// SPDX-License-Identifier: AGPL-3.0-only
//
// XploreSuite: what the console calls its sections. The server's layout named "Settings" is the
// server's configuration (network, storage, TLS, MTA, ...); in a suite that has ONE Settings for
// the user (web/lib/settings-routes.ts, linked from the same menu), it is shown as "Server
// settings" so no menu or switcher offers two different things both called "Settings". The
// layout's name stays the key (routes, the active section); only the label changes.
type Translate = (key: string, fallback: string) => string;

export const SERVER_SETTINGS_LAYOUT = 'Settings';

export function consoleSectionLabel(name: string, t: Translate): string {
  return name === SERVER_SETTINGS_LAYOUT ? t('xs.serverSettings', 'Server settings') : name;
}
