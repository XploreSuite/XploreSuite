// SPDX-License-Identifier: AGPL-3.0-only
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { __resetThemePreviewVarsForTests, selectorBlock, themeTokenVars } from '../theme-preview-vars';

const OTHERS = ':not([data-xs-theme="crisp-grid"]):not([data-xs-theme="friendly-rounded"]):not([data-xs-theme="bold-navy"]):not([data-xs-theme="paper-ink"])';
const CSS = `
:root { --xs-shared: 1px; }
:root${OTHERS} { --xs-c-primary: #5b3fd1; --xs-r-btn: 8px; }
:root${OTHERS}.dark, :root${OTHERS}[data-xs-mode="dark"] { --xs-c-primary: #a594ff; }
:root[data-xs-theme="crisp-grid"] { --xs-c-primary: #111111; --xs-r-btn: 0px; }
:root[data-xs-theme="crisp-grid"].dark, :root[data-xs-theme="crisp-grid"][data-xs-mode="dark"] { --xs-c-primary: #eeeeee; }
@media (prefers-color-scheme: dark) { :root[data-xs-theme="crisp-grid"] { --xs-c-primary: #999999; } }
`;

describe('themeTokenVars', () => {
  let style: HTMLStyleElement;
  beforeEach(() => {
    __resetThemePreviewVarsForTests();
    style = document.createElement('style');
    style.setAttribute('data-xs-tokens', '');
    style.textContent = CSS;
    document.head.appendChild(style);
  });
  afterEach(() => style.remove());

  it('reads a theme light block', () => {
    expect(themeTokenVars('crisp-grid', 'light')).toEqual({ '--xs-c-primary': '#111111', '--xs-r-btn': '0px' });
  });

  it('lays the dark block over the light one', () => {
    expect(themeTokenVars('crisp-grid', 'dark')).toEqual({ '--xs-c-primary': '#eeeeee', '--xs-r-btn': '0px' });
  });

  it('finds the default theme under :root:not(...)', () => {
    expect(themeTokenVars('calm-indigo', 'light')?.['--xs-c-primary']).toBe('#5b3fd1');
    expect(themeTokenVars('calm-indigo', 'dark')?.['--xs-c-primary']).toBe('#a594ff');
  });

  it('returns null without the token sheet', () => {
    style.remove();
    expect(themeTokenVars('paper-ink', 'light')).toBeNull();
  });

  it('tells blocks apart', () => {
    expect(selectorBlock(':root[data-xs-theme="bold-navy"]', 'bold-navy')).toBe('light');
    expect(selectorBlock(':root[data-xs-theme="bold-navy"].dark', 'bold-navy')).toBe('dark');
    expect(selectorBlock(':root[data-xs-theme="bold-navy"]', 'paper-ink')).toBeNull();
    expect(selectorBlock(':root', 'calm-indigo')).toBeNull();
  });
});
