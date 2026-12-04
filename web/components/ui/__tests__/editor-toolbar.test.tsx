import * as React from 'react';
import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { ColorSwatch, FontSizeGlyph, GridSizePicker, SwatchGrid, ToolbarColorMark, ToolbarPopover } from '../editor-toolbar';
import { MenuPanelItem } from '../dropdown-menu';

function Harness({ role, columns, onClose = () => {} }: { role: 'menu' | 'dialog'; columns?: number; onClose?: () => void }) {
  const trigger = React.useRef<HTMLButtonElement>(null);
  const [open, setOpen] = React.useState(true);
  return (
    <div role="toolbar" aria-label="Formatting">
      <button ref={trigger} type="button">Colour</button>
      {open && (
        <ToolbarPopover label="Text colour" role={role} columns={columns} triggerRef={trigger} onClose={() => { setOpen(false); onClose(); }}>
          {columns ? (
            <SwatchGrid columns={columns}>
              {['#000000', '#c5221f', '#188038', '#1967d2'].map((c, i) => (
                <ColorSwatch key={c} color={c} label={`c${i}`} checked={c === '#188038'} />
              ))}
            </SwatchGrid>
          ) : null}
          <MenuPanelItem>Remove colour</MenuPanelItem>
        </ToolbarPopover>
      )}
    </div>
  );
}

describe('ToolbarPopover', () => {
  it('is the library menu panel, named, and focuses the checked entry', () => {
    render(<Harness role="menu" columns={2} />);
    const menu = screen.getByRole('menu', { name: 'Text colour' });
    expect(menu).toHaveClass('xs-menu', 'xs-tbpop');
    expect(document.activeElement).toBe(screen.getByRole('menuitemradio', { name: 'c2' }));
  });

  it('moves in a grid with the arrows, then down to the entries under it', () => {
    render(<Harness role="menu" columns={2} />);
    const c = (n: number) => screen.getByRole('menuitemradio', { name: `c${n}` });
    c(0).focus();
    fireEvent.keyDown(c(0), { key: 'ArrowRight' });
    expect(document.activeElement).toBe(c(1));
    fireEvent.keyDown(c(1), { key: 'ArrowDown' });
    expect(document.activeElement).toBe(c(3));
    fireEvent.keyDown(c(3), { key: 'ArrowDown' });
    expect(document.activeElement).toBe(screen.getByRole('menuitem', { name: 'Remove colour' }));
    fireEvent.keyDown(document.activeElement!, { key: 'Home' });
    expect(document.activeElement).toBe(c(0));
  });

  it('closes on Escape and puts the focus back on its button', () => {
    const onClose = vi.fn();
    render(<Harness role="menu" columns={2} onClose={onClose} />);
    fireEvent.keyDown(document.activeElement!, { key: 'Escape' });
    expect(onClose).toHaveBeenCalled();
    expect(screen.queryByRole('menu')).toBeNull();
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Colour' }));
  });

  it('is a popover card when it is a picker (role dialog)', () => {
    render(<Harness role="dialog" />);
    const dialog = screen.getByRole('dialog', { name: 'Text colour' });
    expect(dialog).toHaveClass('xs-popover', 'xs-tbpop');
  });
});

describe('ColorSwatch', () => {
  it('is a named radio entry carrying its colour as --xs-swatch', () => {
    render(<div role="menu"><ColorSwatch color="#c5221f" label="Dark red" checked /></div>);
    const sw = screen.getByRole('menuitemradio', { name: 'Dark red' });
    expect(sw).toHaveAttribute('aria-checked', 'true');
    expect(sw).toHaveAttribute('title', 'Dark red');
    expect(sw.style.getPropertyValue('--xs-swatch')).toBe('#c5221f');
    expect(sw).toHaveAttribute('data-grid-item');
  });
});

describe('GridSizePicker', () => {
  it('names every cell, lights the cells up to the pointer and picks rows x columns', () => {
    const onPick = vi.fn();
    render(<GridSizePicker rows={2} columns={3} cellLabel={(r, c) => `${r}x${c}`} hint="Pick a size" onPick={onPick} />);
    expect(screen.getByText('Pick a size')).toBeInTheDocument();
    const cell = screen.getByRole('button', { name: '2x2' });
    fireEvent.mouseEnter(cell);
    expect(screen.getAllByRole('button').filter((b) => b.hasAttribute('data-on'))).toHaveLength(4);
    expect(screen.getByText('2 × 2')).toBeInTheDocument();
    fireEvent.click(cell);
    expect(onPick).toHaveBeenCalledWith(2, 2);
  });
});

describe('ToolbarColorMark and FontSizeGlyph', () => {
  it('previews the colour in use only when one is set', () => {
    const { container, rerender } = render(<ToolbarColorMark kind="bar" color="#f9ab00"><svg /></ToolbarColorMark>);
    const mark = container.querySelector('.xs-tbcolor') as HTMLElement;
    expect(mark).toHaveAttribute('data-set');
    expect(mark.style.getPropertyValue('--xs-swatch')).toBe('#f9ab00');
    expect(container.querySelector('.xs-tbcolor-bar')).not.toBeNull();
    rerender(<ToolbarColorMark kind="text" color={null}><svg /></ToolbarColorMark>);
    expect(container.querySelector('.xs-tbcolor')).not.toHaveAttribute('data-set');
  });

  it('shows two As, or the size chosen', () => {
    const { container, rerender } = render(<FontSizeGlyph />);
    expect(container.querySelector('.xs-tbsize')).toHaveAttribute('aria-hidden', 'true');
    rerender(<FontSizeGlyph size="18" />);
    expect(container.textContent).toBe('18');
  });
});
