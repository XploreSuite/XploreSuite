/*
 * SPDX-FileCopyrightText: 2020 Stalwart Labs LLC <hello@stalw.art>
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { useNavigate } from '@admin/lib/router';
import { useTranslation } from '@admin/i18n';
import { LogOut, Menu, Search, Settings, User } from '@/components/icons';
import { appPath, buildSettingsPath } from '@/lib/deep-links';
import { consoleSectionLabel } from '@admin/xploresuite/section-label';
import { Button } from '@/components/ui/button';
import { CommandPalette } from '@admin/components/common/CommandPalette';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { DynamicIcon } from '@admin/components/common/DynamicIcon';
import { useUIStore } from '@admin/stores/uiStore';
import { useAuthStore } from '@admin/stores/authStore';
import { signOutOfWeb } from '@/lib/admin-bridge/web-session';
import { useEffect, useState } from 'react';
import { SIDEBAR_ID } from './sidebarContext';
import { useLayoutNavigation } from './useLayoutNavigation';

const IS_MAC = typeof navigator !== 'undefined' && /Mac|iPhone|iPad|iPod/.test(navigator.userAgent);

// XploreSuite: not a header bar any more. The shared XploreSuite bar is the one
// top bar (brand, app switcher, theme); this is the console's own row at the top
// of its content: navigation toggle, command palette, sections, accounts and
// sign-out (which signs out of the whole product).
export function TopBar() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const toggleSidebar = useUIStore((s) => s.toggleSidebar);
  const setActiveSection = useUIStore((s) => s.setActiveSection);
  const accounts = useAuthStore((s) => s.accounts);
  const activeAccountId = useAuthStore((s) => s.activeAccountId);
  const switchAccount = useAuthStore((s) => s.switchAccount);
  const [signingOut, setSigningOut] = useState(false);
  const sidebarOpen = useUIStore((s) => s.sidebarOpen);
  const { layouts: navigableLayouts, landingPath } = useLayoutNavigation();
  const [paletteOpen, setPaletteOpen] = useState(false);

  useEffect(() => {
    function handleGlobalKeyDown(e: KeyboardEvent) {
      if ((e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setPaletteOpen((open) => !open);
      }
    }
    document.addEventListener('keydown', handleGlobalKeyDown);
    return () => document.removeEventListener('keydown', handleGlobalKeyDown);
  }, []);

  return (
    <div role="toolbar" aria-label={t('xs.consoleToolbar', 'Console')} className="flex h-14 items-center gap-4 px-1">
      <Button
        variant="ghost"
        size="icon"
        onClick={toggleSidebar}
        className="md:hidden"
        aria-label={t('sidebar.toggle', 'Toggle navigation')}
        aria-expanded={sidebarOpen}
        aria-controls={SIDEBAR_ID}
      >
        <Menu aria-hidden="true" className="h-4 w-4" />
      </Button>

      <div className="hidden min-w-0 flex-1 items-center md:flex">
        <button
          type="button"
          onClick={() => setPaletteOpen(true)}
          className="flex h-10 w-full max-w-md items-center gap-2.5 rounded-full bg-card pl-4 pr-2 text-sm text-dim shadow-tile transition-shadow duration-200 hover:shadow-lift"
        >
          <Search aria-hidden="true" className="h-4 w-4" />
          <span className="flex-1 text-left">{t('globalSearch.placeholder', 'Search pages, fields, settings...')}</span>
          <kbd
            aria-hidden="true"
            className="pointer-events-none flex h-6 select-none items-center rounded-full bg-muted px-2.5 font-mono text-[11px] font-medium text-muted-foreground"
          >
            {IS_MAC ? '⌘K' : 'Ctrl K'}
          </kbd>
        </button>
      </div>

      <div className="ml-auto flex items-center gap-1.5">

        <Button
          variant="ghost"
          size="icon"
          className="md:hidden"
          onClick={() => setPaletteOpen(true)}
          aria-label={t('common.search', 'Search')}
        >
          <Search aria-hidden="true" className="h-4 w-4" />
        </Button>

        <CommandPalette open={paletteOpen} onOpenChange={setPaletteOpen} />

        {/* XploreSuite: light/dark toggle lives in the shared XploreSuite bar */}

        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="outline" size="icon-lg" aria-label={t('userMenu', 'User menu')}>
              <User aria-hidden="true" className="h-4 w-4" />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-56">
            {navigableLayouts.length > 0 && (
              <>
                <DropdownMenuLabel>{t('sections', 'Sections')}</DropdownMenuLabel>
                <DropdownMenuGroup>
                  {navigableLayouts.map((layout) => (
                    <DropdownMenuItem
                      key={layout.name}
                      onClick={() => {
                        setActiveSection(layout.name);
                        const path = landingPath(layout);
                        if (path) navigate(path);
                      }}
                    >
                      <DynamicIcon name={layout.icon} className="mr-2 h-4 w-4" />
                      {consoleSectionLabel(layout.name, t)}
                    </DropdownMenuItem>
                  ))}
                </DropdownMenuGroup>
                <DropdownMenuSeparator />
              </>
            )}

            {Object.keys(accounts).length > 0 && (
              <>
                <DropdownMenuLabel>{t('accounts', 'Accounts')}</DropdownMenuLabel>
                <DropdownMenuRadioGroup value={activeAccountId ?? ''} onValueChange={switchAccount}>
                  {Object.entries(accounts).map(([id, info]) => (
                    <DropdownMenuRadioItem key={id} value={id}>
                      {info.name || id}
                    </DropdownMenuRadioItem>
                  ))}
                </DropdownMenuRadioGroup>
                <DropdownMenuSeparator />
              </>
            )}

            {/* XploreSuite: the suite's one Settings (theme, language, notifications, security, each
                app), the same page every app opens (web/lib/settings-routes.ts). */}
            <DropdownMenuItem asChild>
              <a href={appPath(buildSettingsPath('appearance'))} data-testid="admin-menu-settings">
                <Settings aria-hidden="true" className="mr-2 h-4 w-4" />
                {t('xsSettings', 'Settings')}
              </a>
            </DropdownMenuItem>
            <DropdownMenuSeparator />

            <DropdownMenuItem
              disabled={signingOut}
              onClick={() => {
                // XploreSuite: one session. The web sign-out ends it (and the provider's),
                // resets the console (lib/admin-bridge/web-session.ts) and goes to sign-in.
                setSigningOut(true);
                void signOutOfWeb().finally(() => setSigningOut(false));
              }}
            >
              <LogOut aria-hidden="true" className="mr-2 h-4 w-4" />
              {t('logout', 'Logout')}
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
    </div>
  );
}
