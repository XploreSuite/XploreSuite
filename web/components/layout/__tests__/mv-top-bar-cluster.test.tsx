import { fireEvent, render, screen } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';

// Mountain View's right-hand cluster is the same in every app: the keyboard
// shortcuts button works outside mail too. The account avatar (and its "All
// inboxes" row), the menu button and the brand are the suite bar's
// (components/xploresuite/xs-account-items.tsx), not drawn again here.

const nav = vi.hoisted(() => ({ push: vi.fn() }));
const switcher = vi.hoisted(() => ({ drawn: 0 }));

vi.mock('../account-switcher', () => ({
  AccountSwitcher: () => {
    switcher.drawn += 1;
    return null;
  },
}));
vi.mock('@/hooks/use-config', () => ({ useConfig: () => ({ appName: 'Mail' }) }));
vi.mock('@/hooks/use-stalwart-admin', () => ({ useStalwartAdmin: () => false }));
vi.mock('@/i18n/navigation', () => ({
  useRouter: () => ({ push: nav.push, back: vi.fn(), replace: vi.fn() }),
  usePathname: () => '/calendar',
  Link: ({ children }: { children: React.ReactNode }) => children,
}));

const { MvTopBar } = await import('../mv-top-bar');
const { useSettingsStore } = await import('@/stores/settings-store');
const { useAccountStore } = await import('@/stores/account-store');
const { usePolicyStore } = await import('@/stores/policy-store');
const { DEFAULT_POLICY } = await import('@/lib/admin/types');
const appCommands = await import('@/lib/app-commands');
const { getTopBarAppHandlers } = await import('@/lib/xploresuite/top-bar-app-handlers');

const twoAccounts = [
  { id: 'a', isConnected: true },
  { id: 'b', isConnected: true },
];

beforeEach(() => {
  nav.push.mockClear();
  switcher.drawn = 0;
  usePolicyStore.setState({ policy: { ...DEFAULT_POLICY, features: { ...DEFAULT_POLICY.features, unifiedCrossAccountEnabled: true } } });
  useSettingsStore.setState({ enableUnifiedMailbox: true, unifiedCrossAccount: true } as never);
  useAccountStore.setState({ accounts: twoAccounts } as never);
});

describe('Mountain View top bar outside mail', () => {
  it('opens the keyboard shortcuts without a handler from the app', () => {
    const opened = vi.fn();
    window.addEventListener(appCommands.KEYBOARD_SHORTCUTS_OPEN_EVENT, opened);
    render(<MvTopBar />);
    fireEvent.click(screen.getByRole('button', { name: 'keyboard_shortcuts' }));
    expect(opened).toHaveBeenCalled();
    window.removeEventListener(appCommands.KEYBOARD_SHORTCUTS_OPEN_EVENT, opened);
  });

  it('draws no account avatar, menu button, brand or app grid: the suite bar above has them', () => {
    const { container } = render(<MvTopBar />);
    expect(switcher.drawn).toBe(0);
    expect(screen.queryByRole('button', { name: 'mobile.toggle_menu' })).toBeNull();
    expect(container.querySelector('img')).toBeNull();
    expect(container.textContent).not.toContain('XploreSuite');
    expect(screen.queryByRole('button', { name: 'add_app' })).toBeNull();
  });

  it("hands the page's sidebar-app handlers to the suite bar's grid while mounted", () => {
    const onInlineApp = vi.fn();
    const onManageApps = vi.fn();
    const onCloseInlineApp = vi.fn();
    const { rerender, unmount } = render(
      <MvTopBar onInlineApp={onInlineApp} onManageApps={onManageApps} onCloseInlineApp={onCloseInlineApp} activeAppId={null} />,
    );
    expect(getTopBarAppHandlers()).toMatchObject({ onInlineApp, onManageApps, onCloseInlineApp, activeAppId: null });
    rerender(<MvTopBar onInlineApp={onInlineApp} onManageApps={onManageApps} onCloseInlineApp={onCloseInlineApp} activeAppId="wiki" />);
    expect(getTopBarAppHandlers()?.activeAppId).toBe('wiki');
    unmount();
    expect(getTopBarAppHandlers()).toBeNull();
  });

  it("a bar without handlers (the tab bar's rail beside it) never hides the page's", () => {
    const onManageApps = vi.fn();
    render(
      <>
        <MvTopBar onManageApps={onManageApps} />
        <MvTopBar />
      </>,
    );
    expect(getTopBarAppHandlers()?.onManageApps).toBe(onManageApps);
  });
});
