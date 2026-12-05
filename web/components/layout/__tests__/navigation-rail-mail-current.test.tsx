import React from 'react';
import { render } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

// Mail's rail item links to "/", but the mail app is also served at /mail/<mailbox>/<message>
// (the e2e and the real-screen harness open it there, and the app's own links go there). The item
// was marked current only on "/" outside Mountain View, so on /mail the rail showed no current app.

let pathname = '/';
vi.mock('next-intl', () => ({
  useTranslations: () => (key: string) => key,
  useLocale: () => 'en',
}));
vi.mock('../account-switcher', () => ({ AccountSwitcher: () => null }));
vi.mock('@/components/plugins/plugin-slot', () => ({ PluginSlot: () => null }));
vi.mock('@/components/keyboard-shortcuts-modal', () => ({ KeyboardShortcutsModal: () => null }));
vi.mock('@/components/search/search-box', () => ({ SearchBox: () => null }));
vi.mock('@/hooks/use-config', () => ({
  useConfig: () => ({ appName: 'Mail', appLogoLightUrl: '/logo.svg', appLogoDarkUrl: '/logo.svg' }),
}));
vi.mock('@/hooks/use-stalwart-admin', () => ({ useStalwartAdmin: () => false }));
vi.mock('@/i18n/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), back: vi.fn(), replace: vi.fn() }),
  usePathname: () => pathname,
  Link: ({ children, href, ...rest }: { children: React.ReactNode; href: string }) => <a href={href} {...rest}>{children}</a>,
}));

const { NavigationRail } = await import('../navigation-rail');
const { useUpdateStore } = await import('@/stores/update-store');

beforeEach(() => {
  useUpdateStore.setState({ startPolling: vi.fn() } as never);
});

function mailItem(container: HTMLElement) {
  return container.querySelector('[data-xs-app="mail"]');
}

describe('the rail marks Mail as the open app', () => {
  it.each(['/', '/mail', '/mail/inbox', '/mail/inbox/M123'])('on %s', (path) => {
    pathname = path;
    const { container } = render(<NavigationRail orientation="vertical" />);
    expect(mailItem(container)?.getAttribute('aria-current')).toBe('page');
  });

  it.each(['/calendar', '/mailbox-rules', '/settings'])('not on %s', (path) => {
    pathname = path;
    const { container } = render(<NavigationRail orientation="vertical" />);
    expect(mailItem(container)?.hasAttribute('aria-current')).toBe(false);
  });
});
