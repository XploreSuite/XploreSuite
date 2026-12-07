/**
 * A control at the top of a dialog's body keeps its whole focus outline: the body scrolls and clips, so it
 * keeps room inside its top edge for the outline app/accessibility.css draws outside every control
 * (--focus-ring-width at --focus-ring-offset), and gives it back above, so nothing moves.
 * jsdom applies no stylesheet: the markup is checked here, the CSS rules as text.
 */
import { readFileSync } from 'fs';
import path from 'path';
import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { DialogPanel } from '../dialog';

const read = (file: string) => readFileSync(path.join(process.cwd(), file), 'utf8').replace(/\r\n/g, '\n').replace(/\/\*[\s\S]*?\*\//g, '');
const rule = (css: string, selector: string) => {
  const at = css.indexOf(`${selector} {`);
  expect(at, selector).toBeGreaterThan(-1);
  return css.slice(css.indexOf('{', at) + 1, css.indexOf('}', at)).replace(/\s+/g, ' ').trim();
};

const body = (bodyClassName?: string) => {
  const { unmount } = render(
    <DialogPanel title="Attach from files" bodyClassName={bodyClassName} testId="panel">
      <input aria-label="search" />
    </DialogPanel>,
  );
  const el = screen.getByTestId('panel').querySelector('.xs-dialog-body')!;
  const room = el.hasAttribute('data-ring-room');
  unmount();
  return room;
};

describe('dialog body: room for the focus outline of a control at its top', () => {
  it('keeps it unless the caller spaces the body top itself', () => {
    expect(body()).toBe(true);
    expect(body('flex-1 flex flex-col gap-2')).toBe(true);
    expect(body('px-2')).toBe(true);
    expect(body('px-0 pb-0 max-h-96 min-h-0')).toBe(true);
    for (const own of ['p-0 flex-1', 'pt-4', 'px-0 pb-0 mt-3 border-t', 'py-2', 'sm:pt-2', '-mt-1', 'my-2']) {
      expect(body(own), own).toBe(false);
    }
  });

  it('is the outline width plus its offset inside the top, given back above, and none extra on a scrolling body', () => {
    const css = read('components/ui/styles/overlays.css');
    const room = rule(css, '.xs-dialog-body[data-ring-room]');
    expect(room).toContain('--xs-dialog-ring-room: calc(var(--focus-ring-width, 2px) + var(--focus-ring-offset, 2px))');
    expect(room).toContain('padding-top: var(--xs-dialog-ring-room)');
    expect(room).toContain('margin-top: calc(var(--xs-dialog-ring-room) * -1)');
    expect(rule(css, '.xs-dialog[data-scroll] .xs-dialog-body[data-ring-room]')).toBe('margin-top: 0;');
  });

  it('draws the outline inside the filter that sticks to the top of a scrolling folder list', () => {
    const css = read('app/accessibility.css');
    const sel = 'html:root[data-focus-always="on"] .xs-pick-sticky .xs-search > input:focus:focus:focus:focus:focus';
    expect(css).toContain('html:root .xs-pick-sticky .xs-search > input:focus-visible:focus-visible:focus-visible:focus-visible:focus-visible,');
    expect(rule(css, sel)).toBe('outline-offset: calc(var(--focus-ring-width) * -1) !important;');
  });
});
