import { readFileSync } from 'fs';
import path from 'path';
import { describe, it, expect, afterEach } from 'vitest';
import { snapshotHostTheme, themeSnapshotToCSS, type ThemeSnapshot } from '../plugin-sandbox/host-theme';

describe('host-theme', () => {
  describe('themeSnapshotToCSS', () => {
    it('emits the token values, font, and color-scheme', () => {
      const snapshot: ThemeSnapshot = {
        dark: false,
        fontFamily: 'Inter, sans-serif',
        vars: { '--color-background': '#ffffff', '--color-foreground': '#0f172a' },
      };
      const css = themeSnapshotToCSS(snapshot);
      expect(css).toContain('--color-background: #ffffff;');
      expect(css).toContain('--color-foreground: #0f172a;');
      expect(css).toContain('font-family: Inter, sans-serif;');
      expect(css).toContain('color-scheme: light;');
      // Body inherits the theme foreground so unstyled plugin text adapts.
      expect(css).toContain('color: var(--color-foreground, inherit);');
      expect(css).toContain('background: transparent;');
    });

    it("applies the user's font size so rem units in a slot match the app", () => {
      const css = themeSnapshotToCSS({ dark: false, fontFamily: 'x', vars: { '--font-size-base': '17px' } });
      expect(css).toMatch(/:root \{[^}]*font-size: var\(--font-size-base\);/);
    });

    it('reports a dark color-scheme when dark', () => {
      const css = themeSnapshotToCSS({ dark: true, fontFamily: 'sans-serif', vars: {} });
      expect(css).toContain('color-scheme: dark;');
    });
  });

  describe('snapshotHostTheme', () => {
    afterEach(() => {
      document.documentElement.classList.remove('dark');
      document.documentElement.removeAttribute('style');
    });

    it('reads the dark flag and declared tokens off <html>', () => {
      document.documentElement.classList.add('dark');
      document.documentElement.style.setProperty('--color-background', '#0a0a0a');
      const snapshot = snapshotHostTheme();
      expect(snapshot.dark).toBe(true);
      expect(snapshot.vars['--color-background']).toBe('#0a0a0a');
      expect(snapshot.fontFamily).toBeTruthy();
    });

    it('carries every theme token the kit Button and Input are styled with', () => {
      // The plugin kit renders the app's own Button, Input, Switch, Select and empty state inside
      // the frame with the library stylesheets app/(sandbox)/plugin-kit.css imports, so each --xs-*
      // token they read (and do not set themselves) has to reach the frame or the control loses
      // its colours and shape.
      const root = path.resolve(__dirname, '../..');
      const kitCss = readFileSync(path.join(root, 'app/(sandbox)/plugin-kit.css'), 'utf8');
      const imported = [...kitCss.matchAll(/@import "\.\.\/\.\.\/([^"]+\.css)"/g)].map((m) => m[1]);
      expect(imported).toContain('components/ui/styles/actions.css');
      const sources = imported.map((f) => readFileSync(path.join(root, f), 'utf8')).join('\n');
      const set = new Set([...sources.matchAll(/(--xs-[a-z0-9]+(?:-[a-z0-9]+)*)\s*:/g)].map((m) => m[1]));
      const used = [...new Set([...sources.matchAll(/var\((--xs-[a-z0-9]+(?:-[a-z0-9]+)*)/g)].map((m) => m[1]))]
        .filter((token) => !set.has(token));
      expect(used).toContain('--xs-c-primary');
      for (const token of used) document.documentElement.style.setProperty(token, '1px');
      const snapshot = snapshotHostTheme();
      expect(used.filter((token) => snapshot.vars[token] === undefined)).toEqual([]);
    });
  });
});
