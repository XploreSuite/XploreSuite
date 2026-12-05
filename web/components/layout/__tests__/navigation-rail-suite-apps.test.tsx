import React from 'react';
import { render } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

// The desktop rail lists the suite's apps as the top bar's app grid does: DEFAULT_SWITCHER_APPS, in
// its order, by the one availability rule (lib/xploresuite/suite-apps.ts), less Settings and Account
// (the rail's foot). Tasks, as an app of their own, follow Calendar; the operator's and the user's
// sidebar apps (#931) come after the suite's. The phone tab bar keeps its own items.

const env = vi.hoisted(() => ({ pathname: '/', admin: false, office: true }));
vi.mock('../account-switcher', () => ({ AccountSwitcher: () => null }));
vi.mock('@/components/plugins/plugin-slot', () => ({ PluginSlot: () => null }));
vi.mock('@/components/keyboard-shortcuts-modal', () => ({ KeyboardShortcutsModal: () => null }));
vi.mock('@/components/search/search-box', () => ({ SearchBox: () => null }));
vi.mock('@/hooks/use-config', () => ({ useConfig: () => ({ appName: 'Mail' }) }));
vi.mock('@/hooks/use-stalwart-admin', () => ({ useStalwartAdmin: () => env.admin }));
vi.mock('@/components/xploresuite/office/xs-office', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  isXsOfficeEnabled: () => env.office,
}));
vi.mock('@/hooks/use-resolved-sidebar-apps', () => ({
  useResolvedSidebarApps: () => [
    { id: 'crm', name: 'CRM', url: 'https://crm.example.test', icon: 'Globe', openMode: 'inline', showOnMobile: true },
  ],
}));
vi.mock('@/i18n/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), back: vi.fn(), replace: vi.fn() }),
  usePathname: () => env.pathname,
  Link: ({ children, href, ...rest }: { children: React.ReactNode; href: string }) => <a href={href} {...rest}>{children}</a>,
}));

const { NavigationRail } = await import('../navigation-rail');
const { useUpdateStore } = await import('@/stores/update-store');
const { useSettingsStore } = await import('@/stores/settings-store');
const { useCalendarStore } = await import('@/stores/calendar-store');
const { usePolicyStore } = await import('@/stores/policy-store');
const { useAuthStore } = await import('@/stores/auth-store');
const { useEmailStore } = await import('@/stores/email-store');

let gates: Record<string, boolean>;

beforeEach(() => {
  env.pathname = '/';
  env.admin = true;
  env.office = true;
  gates = {};
  useUpdateStore.setState({ startPolling: vi.fn() } as never);
  useSettingsStore.getState().resetToDefaults();
  useSettingsStore.setState({ unreadCountStyle: 'count' });
  useCalendarStore.setState({ supportsCalendar: true });
  usePolicyStore.setState({ isFeatureEnabled: (f: string) => gates[f] ?? true } as never);
  useAuthStore.setState({ client: { supportsFiles: () => true, supportsContacts: () => true } } as never);
  useEmailStore.setState({ mailboxes: [] } as never);
});

const railApps = (container: HTMLElement) =>
  [...container.querySelectorAll<HTMLElement>('[data-xs-rail-root] nav [data-xs-rail-item]')].map((el) => el.dataset.xsApp);
const item = (container: HTMLElement, id: string) => container.querySelector<HTMLElement>(`[data-xs-rail-root] [data-xs-app="${id}"]`);

describe('the desktop rail lists the suite apps', () => {
  it.each([true, false])('in the grid\'s order, without Settings and Account (collapsed: %s)', (collapsed) => {
    const { container } = render(<NavigationRail orientation="vertical" collapsed={collapsed} />);
    expect(railApps(container)).toEqual(['mail', 'calendar', 'contacts', 'files', 'docs', 'sheets', 'slides', 'admin']);
    // Settings stays at the foot, outside the apps' list; Account is not a rail item
    expect(container.querySelector('[data-xs-rail-root] nav [data-xs-app="settings"]')).toBeNull();
    expect(item(container, 'settings')).not.toBeNull();
    expect(item(container, 'account')).toBeNull();
  });

  it('names them as the grid does, links them where the grid does', () => {
    const { container } = render(<NavigationRail orientation="vertical" collapsed />);
    expect(item(container, 'docs')?.getAttribute('aria-label')).toBe('top_bar.docs');
    expect(item(container, 'docs')?.getAttribute('href')).toBe('/files?office=docs');
    expect(item(container, 'calendar')?.getAttribute('aria-label')).toBe('sidebar.calendar');
    expect(item(container, 'admin')?.getAttribute('href')).toMatch(/\/admin$/);
  });

  it.each([
    ['/contacts', 'contacts'],
    ['/calendar/week', 'calendar'],
    ['/files', 'files'],
    ['/mail/inbox', 'mail'],
  ])('marks the current app on %s, and only it', (path, current) => {
    env.pathname = path;
    const { container } = render(<NavigationRail orientation="vertical" collapsed />);
    const marked = [...container.querySelectorAll<HTMLElement>('[data-xs-rail-root] nav [aria-current="page"]')].map((el) => el.dataset.xsApp);
    expect(marked).toEqual([current]);
  });

  it('marks Admin on the admin panel, before the console check has answered', () => {
    env.admin = false;
    const { container } = render(<NavigationRail orientation="vertical" collapsed adminActive />);
    expect(railApps(container)).toContain('admin');
    expect(item(container, 'admin')?.getAttribute('aria-current')).toBe('page');
  });

  it('keeps the unread badge on Mail, said with its name', () => {
    useEmailStore.setState({ mailboxes: [{ id: 'in', role: 'inbox', unreadEmails: 3 }] } as never);
    const { container } = render(<NavigationRail orientation="vertical" collapsed />);
    const mail = item(container, 'mail')!;
    expect(mail.querySelector('.xs-app-badge')?.textContent).toBe('3');
    expect(mail.getAttribute('aria-label')).toBe('name_unread');
    for (const id of ['calendar', 'docs', 'admin']) expect(item(container, id)?.querySelector('.xs-app-badge')).toBeNull();
  });

  it('puts Tasks, as an app of their own, right after Calendar', () => {
    useSettingsStore.setState({ enableCalendarTasks: true, showTasksApp: true });
    const { container } = render(<NavigationRail orientation="vertical" collapsed />);
    expect(railApps(container).slice(0, 4)).toEqual(['mail', 'calendar', 'tasks', 'contacts']);
  });

  it('puts the operator\'s and the user\'s sidebar apps after the suite\'s', () => {
    const { container } = render(<NavigationRail orientation="vertical" collapsed />);
    const crm = [...container.querySelectorAll('[data-xs-rail-root] nav .xs-app')].find((el) => el.querySelector('.xs-app-lbl')?.textContent === 'CRM')!;
    expect(crm).not.toBeNull();
    expect(item(container, 'admin')!.compareDocumentPosition(crm) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });
});

describe('an app this session cannot open is not listed', () => {
  it.each([
    ['the server has no calendars', () => useCalendarStore.setState({ supportsCalendar: false }), ['calendar']],
    ['the admin turned the calendar off', () => { gates.calendarEnabled = false; }, ['calendar']],
    ['the admin turned contacts off', () => { gates.contactsEnabled = false; }, ['contacts']],
    ['the account has no FileNode', () => useAuthStore.setState({ client: { supportsFiles: () => false, supportsContacts: () => true } } as never), ['files', 'docs', 'sheets', 'slides']],
    ['no office editor in this build', () => { env.office = false; }, ['docs', 'sheets', 'slides']],
    ['no login may open the console', () => { env.admin = false; }, ['admin']],
  ])('%s', (_why, arrange, hidden) => {
    arrange();
    const { container } = render(<NavigationRail orientation="vertical" collapsed />);
    const listed = railApps(container);
    for (const id of hidden) expect(listed).not.toContain(id);
    expect(listed.length).toBe(8 - hidden.length);
  });

  it('a mail-only session (the e2e emulator without --suite-apps): Mail alone', () => {
    env.admin = false;
    useCalendarStore.setState({ supportsCalendar: false });
    useAuthStore.setState({ client: { supportsFiles: () => false, supportsContacts: () => false } } as never);
    const { container } = render(<NavigationRail orientation="vertical" collapsed />);
    expect(railApps(container)).toEqual(['mail']);
  });
});

describe('the next boot\'s skeleton', () => {
  it('is told whether Docs, Sheets and Slides were listed (one hint: docs)', async () => {
    const { BOOT_HINTS_KEY } = await import('@/lib/boot-skeleton/keys');
    const { resetRailHintsMemo } = await import('@/lib/boot-skeleton/hints');
    resetRailHintsMemo();
    const { unmount } = render(<NavigationRail orientation="vertical" collapsed />);
    expect(JSON.parse(localStorage.getItem(BOOT_HINTS_KEY)!).rail).toEqual(expect.arrayContaining(['mail', 'files', 'docs', 'admin']));
    unmount();
    env.office = false;
    resetRailHintsMemo();
    render(<NavigationRail orientation="vertical" collapsed />);
    expect(JSON.parse(localStorage.getItem(BOOT_HINTS_KEY)!).rail).not.toContain('docs');
  });
});

describe('the phone tab bar keeps its items', () => {
  it('mail, calendar, contacts, files, the sidebar apps, admin; no Docs, Sheets or Slides', () => {
    const { container } = render(<NavigationRail orientation="horizontal" />);
    const tabs = [...container.querySelectorAll<HTMLElement>('[data-mobile-navigation-scroll] .xs-app')]
      .map((el) => el.dataset.app ?? el.querySelector('.xs-app-lbl')?.textContent);
    expect(tabs).toEqual(['mail', 'calendar', 'contacts', 'files', 'CRM', 'admin']);
  });
});
