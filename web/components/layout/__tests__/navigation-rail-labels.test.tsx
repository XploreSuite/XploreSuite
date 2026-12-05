import React from 'react';
import { render } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

// In the themes that label the rail (Bold Navy: names under the icons) every rail item shows its
// name, the bell, Accessibility and Keyboard shortcuts included, as Settings and the apps do: they
// are all the library's rail item (.xs-app with an .xs-app-ic and an .xs-app-lbl). The bell and the
// tools were icon buttons, so their names were missing beside Settings'.

vi.mock('next-intl', () => ({
  useTranslations: () => (key: string) => key,
  useLocale: () => 'en',
  useFormatter: () => ({ relativeTime: () => '', dateTime: () => '' }),
}));
vi.mock('../account-switcher', () => ({ AccountSwitcher: () => null }));
vi.mock('@/components/plugins/plugin-slot', () => ({ PluginSlot: () => null }));
vi.mock('@/components/keyboard-shortcuts-modal', () => ({ KeyboardShortcutsModal: () => null }));
vi.mock('@/components/search/search-box', () => ({ SearchBox: () => null }));
vi.mock('@/hooks/use-config', () => ({ useConfig: () => ({ appName: 'Mail' }) }));
vi.mock('@/hooks/use-stalwart-admin', () => ({ useStalwartAdmin: () => false }));
vi.mock('@/i18n/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), back: vi.fn(), replace: vi.fn() }),
  usePathname: () => '/mail',
  Link: ({ children, href, ...rest }: { children: React.ReactNode; href: string }) => <a href={href} {...rest}>{children}</a>,
}));

const { NavigationRail } = await import('../navigation-rail');
const { useUpdateStore } = await import('@/stores/update-store');
const { useSettingsStore } = await import('@/stores/settings-store');

beforeEach(() => {
  useUpdateStore.setState({ startPolling: vi.fn() } as never);
  useSettingsStore.getState().resetToDefaults();
  useSettingsStore.getState().updateSetting('showAccessibilityButton', true);
});

function label(el: Element | null): string | null {
  return el?.querySelector(':scope > .xs-app-lbl')?.textContent ?? null;
}

describe('every rail item carries its name', () => {
  it.each([true, false])('the bell, Accessibility and Keyboard shortcuts are rail items with labels (collapsed: %s)', (collapsed) => {
    const { container } = render(<NavigationRail orientation="vertical" collapsed={collapsed} />);
    const bell = container.querySelector('[data-notification-bell]');
    const access = container.querySelector('[data-testid="rail-accessibility"]');
    const keys = container.querySelector('[data-tour="nav-shortcuts"]');
    for (const el of [bell, access, keys]) {
      expect(el?.classList.contains('xs-app')).toBe(true);
      expect(el?.querySelector(':scope > .xs-app-ic')).not.toBeNull();
    }
    expect(label(bell)).toBe('title');
    expect(label(access)).toBe('accessibility');
    expect(label(keys)).toBe('keyboard_shortcuts');
    // Their names for assistive tech stay on the button.
    expect(bell?.getAttribute('aria-label')).toBe('title');
    expect(keys?.getAttribute('aria-label')).toBe('keyboard_shortcuts');
  });

  it('leaves no rail item without a label', () => {
    const { container } = render(<NavigationRail orientation="vertical" collapsed />);
    const items = [...container.querySelectorAll('[data-xs-rail-root] .xs-app')];
    expect(items.length).toBeGreaterThan(3);
    for (const item of items) expect(label(item), item.outerHTML.slice(0, 120)).toBeTruthy();
  });

  it('spans the rail: the column does not centre (shrink) its items', () => {
    const { container } = render(<NavigationRail orientation="vertical" collapsed />);
    expect(container.querySelector('[data-xs-rail-root]')?.classList.contains('items-center')).toBe(false);
  });
});

describe('one rail, one item width', () => {
  it('insets the footer group (Settings, the bell, the tools) as the apps\' column and fills it, as the apps do', async () => {
    const { readFileSync } = await import('node:fs');
    const { join } = await import('node:path');
    const css = readFileSync(join(process.cwd(), 'app/xs-layout.css'), 'utf8');
    const rule = (selector: string) => {
      const at = css.indexOf(`${selector} {`);
      expect(at, selector).toBeGreaterThan(-1);
      return css.slice(at + selector.length + 2, css.indexOf('}', at));
    };
    const root = ':root[data-xs-theme] [data-xs-rail-root][data-collapsed]';
    const padding = (body: string) => body.match(/(?:^|;|\s)padding:\s*([^;]+);/)?.[1].trim();
    expect(padding(rule(`${root} > div:last-child`))).toBe(padding(rule(`${root} > nav`)));
    expect(rule(`${root} > div:last-child > .xs-app`)).toMatch(/width:\s*100%/);
    // The apps fill their column too (styles/shell.css .xs-app width: 100%).
    const shell = readFileSync(join(process.cwd(), 'components/ui/styles/shell.css'), 'utf8');
    expect(shell.slice(shell.indexOf('.xs-app {'), shell.indexOf('}', shell.indexOf('.xs-app {')))).toMatch(/width:\s*100%/);
  });
});
