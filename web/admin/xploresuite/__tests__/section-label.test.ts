// SPDX-License-Identifier: AGPL-3.0-only
// XploreSuite: the console's server-configuration section is "Server settings", so its user menu
// offers one "Settings" (the suite's) and one "Server settings", never two "Settings".
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { consoleSectionLabel, SERVER_SETTINGS_LAYOUT } from '../section-label';

const t = (_key: string, fallback: string) => fallback;

describe('console section labels', () => {
  it('names the server configuration section "Server settings" and leaves the others as the server names them', () => {
    expect(consoleSectionLabel(SERVER_SETTINGS_LAYOUT, t)).toBe('Server settings');
    expect(consoleSectionLabel('Management', t)).toBe('Management');
    expect(consoleSectionLabel('Account', t)).toBe('Account');
  });

  it('is what the user menu and the section switcher show, so "Settings" is in the menu once', () => {
    const layouts = ['Management', 'Settings', 'Account'];
    const menu = [...layouts.map((name) => consoleSectionLabel(name, t)), 'Settings' /* the suite's (TopBar) */];
    expect(menu.filter((label) => label === 'Settings')).toHaveLength(1);
    const dir = resolve(process.cwd(), 'admin/components/layout');
    expect(readFileSync(resolve(dir, 'TopBar.tsx'), 'utf8')).toContain('{consoleSectionLabel(layout.name, t)}');
    const sidebar = readFileSync(resolve(dir, 'Sidebar.tsx'), 'utf8');
    expect(sidebar).toContain('aria-label={consoleSectionLabel(target.name, t)}');
    expect(sidebar).toContain('{consoleSectionLabel(target.name, t)}</TooltipContent>');
  });
});
