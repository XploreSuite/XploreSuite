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
import { Dialog, DialogPanel } from '../dialog';

const read = (file: string) => readFileSync(path.join(process.cwd(), file), 'utf8').replace(/\r\n/g, '\n').replace(/\/\*[\s\S]*?\*\//g, '');
const rule = (css: string, selector: string) => {
  const at = css.indexOf(`${selector} {`);
  expect(at, selector).toBeGreaterThan(-1);
  return css.slice(css.indexOf('{', at) + 1, css.indexOf('}', at)).replace(/\s+/g, ' ').trim();
};

const body = (props: { bodyClassName?: string; bodyRingRoom?: boolean } = {}) => {
  const { unmount } = render(
    <DialogPanel title="Attach from files" testId="panel" {...props}>
      <input aria-label="search" />
    </DialogPanel>,
  );
  const el = screen.getByTestId('panel').querySelector('.xs-dialog-body')!;
  const room = el.hasAttribute('data-ring-room');
  unmount();
  return room;
};

describe('dialog body: room for the focus outline of a control at its top', () => {
  it('keeps it by default, whatever the body classes, and drops it only when the caller says bodyRingRoom={false}', () => {
    expect(body()).toBe(true);
    expect(body({ bodyClassName: 'flex-1 flex flex-col gap-2' })).toBe(true);
    expect(body({ bodyClassName: 'pt-4' })).toBe(true);
    expect(body({ bodyRingRoom: true })).toBe(true);
    expect(body({ bodyRingRoom: false })).toBe(false);
    expect(body({ bodyClassName: 'p-0', bodyRingRoom: false })).toBe(false);
  });

  it('is passed through Dialog, and each caller that opts out says why', () => {
    for (const file of [
      'components/contacts/directory-picker-dialog.tsx',
      'components/layout/sidebar-apps-modal.tsx',
      'components/templates/template-picker.tsx',
      'components/trusted-senders-modal.tsx',
    ]) {
      const src = readFileSync(path.join(process.cwd(), file), 'utf8');
      const at = src.indexOf('bodyRingRoom={false}');
      expect(at, file).toBeGreaterThan(-1);
      const before = src.slice(0, at).trimEnd().split('\n').pop()!.trim();
      expect(before.startsWith('//'), `${file}: a one-line reason above bodyRingRoom={false}`).toBe(true);
    }
    const { unmount } = render(<Dialog isOpen onClose={() => {}} title="Pick" bodyRingRoom={false}><input aria-label="q" /></Dialog>);
    expect(document.querySelector('.xs-dialog-body')).not.toHaveAttribute('data-ring-room');
    unmount();
    render(<Dialog isOpen onClose={() => {}} title="Pick"><input aria-label="q" /></Dialog>);
    expect(document.querySelector('.xs-dialog-body')).toHaveAttribute('data-ring-room');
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
