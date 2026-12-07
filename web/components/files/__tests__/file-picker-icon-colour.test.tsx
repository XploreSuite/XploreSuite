/**
 * The file picker's rows keep each file's type colour (the file list's, getFileIconByName's .xs-ftype-*):
 * PickerRow draws the icon as given, and no menu/picker row rule recolours it, apart from a danger row
 * and the command palette. jsdom applies no stylesheet: the markup is checked here, the CSS as text.
 */
import { readFileSync } from 'fs';
import path from 'path';
import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { PickerRow } from '@/components/ui/picker-row';
import { getFileIconByName } from '../file-icons';

const css = (file: string) => readFileSync(path.join(process.cwd(), file), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');

describe('file picker row icons', () => {
  it('keeps the icon getFileIconByName gives, type colour class and all', () => {
    for (const name of ['Reservations December.csv', 'Welcome deck.pptx', 'menu.pdf']) {
      const icon = render(<>{getFileIconByName(name, 'sm')}</>).container.querySelector('svg')!;
      const want = [...icon.classList].find((c) => c.startsWith('xs-ftype-'));
      expect(want, name).toBeTruthy();
      const { unmount } = render(<PickerRow role="checkbox" aria-checked={false} icon={getFileIconByName(name, 'sm')}>{name}</PickerRow>);
      const row = screen.getByRole('checkbox', { name });
      expect(row.querySelector(':scope > svg')).toHaveClass('xs-ic', want!);
      unmount();
    }
  });

  it('has no menu or picker row rule that recolours a plain row icon', () => {
    const rules = ['components/ui/styles/overlays.css', 'components/ui/styles/pickers.css']
      .flatMap((f) => [...css(f).matchAll(/([^{}]+)\{([^}]*)\}/g)])
      .filter(([, sel, body]) => /\b(xs-menu-item|xs-pick-row)\b/.test(sel) && /(svg|\.xs-ic)/.test(sel) && /(^|;)\s*color\s*:/.test(body))
      .map(([, sel]) => sel.trim().replace(/\s+/g, ' '));
    expect(rules).toEqual([
      '.xs-menu-item[data-variant="danger"] > svg',
      '.xs-cmd .xs-menu-item > svg, .xs-cmd-list .xs-menu-item > svg',
    ]);
  });
});
