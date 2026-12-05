import { useState } from 'react';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { Drawer, DrawerPanel, Sheet } from '../drawer';

afterEach(() => vi.useRealTimers());

describe('Drawer', () => {
  it('is a modal dialog in a portal, labelled and described, over a scrim', () => {
    const { container } = render(
      <div>
        <Drawer isOpen onClose={() => {}} title="Kovalam Spice" description="Supplier">
          <input aria-label="GSTIN" />
        </Drawer>
      </div>,
    );
    const drawer = screen.getByRole('dialog', { name: 'Kovalam Spice' });
    expect(container.contains(drawer)).toBe(false);
    expect(drawer).toHaveAttribute('aria-modal', 'true');
    expect(drawer).toHaveAccessibleDescription('Supplier');
    expect(drawer).toHaveClass('xs-drawer');
    expect(drawer).toHaveAttribute('data-size', 'md');
    expect(drawer).toHaveAttribute('data-state', 'open');
    expect(drawer.parentElement).toHaveClass('xs-scrim', 'fixed', 'justify-end');
  });

  it('moves the focus in, closes on Escape, slides out and gives the focus back', () => {
    vi.useFakeTimers();
    function Host() {
      const [open, setOpen] = useState(false);
      return (
        <>
          <button type="button" onClick={() => setOpen(true)}>opener</button>
          <Drawer isOpen={open} onClose={() => setOpen(false)} title="Supplier">
            <input aria-label="GSTIN" />
          </Drawer>
        </>
      );
    }
    render(<Host />);
    const opener = screen.getByText('opener');
    opener.focus();
    fireEvent.click(opener);
    const drawer = screen.getByRole('dialog', { name: 'Supplier' });
    expect(drawer.contains(document.activeElement)).toBe(true);
    fireEvent.keyDown(document.activeElement as HTMLElement, { key: 'Escape' });
    // Leaving: still drawn, closed and inert, until the slide ends.
    expect(drawer).toHaveAttribute('data-state', 'closed');
    expect(drawer.parentElement).toHaveAttribute('inert');
    expect(document.activeElement).toBe(opener);
    act(() => { vi.advanceTimersByTime(500); });
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('closes from the close button and a click on the scrim, not while dirty', () => {
    const onClose = vi.fn();
    const { rerender } = render(<Drawer isOpen onClose={onClose} title="T"><p>x</p></Drawer>);
    fireEvent.click(screen.getByRole('button', { name: 'close' }));
    expect(onClose).toHaveBeenCalledTimes(1);
    const scrim = screen.getByRole('dialog').parentElement as HTMLElement;
    fireEvent.mouseDown(scrim);
    fireEvent.click(scrim);
    expect(onClose).toHaveBeenCalledTimes(2);
    rerender(<Drawer isOpen onClose={onClose} title="T" dirty><p>x</p></Drawer>);
    fireEvent.mouseDown(scrim);
    fireEvent.click(scrim);
    expect(onClose).toHaveBeenCalledTimes(2);
  });

  it('keeps Tab inside', () => {
    render(
      <Drawer isOpen onClose={() => {}} title="T" showClose={false} footer={<button type="button">Save</button>}>
        <input aria-label="first" />
      </Drawer>,
    );
    const save = screen.getByRole('button', { name: 'Save' });
    save.focus();
    fireEvent.keyDown(save, { key: 'Tab' });
    expect(document.activeElement).toBe(screen.getByLabelText('first'));
  });

  it('renders nothing while closed; Sheet is the same component', () => {
    render(<Sheet isOpen={false} onClose={() => {}} title="T" />);
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(Sheet).toBe(Drawer);
  });

  it('draws its panel in place, not modal, for the gallery', () => {
    render(<DrawerPanel static modal={false} size="lg" title="Kovalam Spice">body</DrawerPanel>);
    const panel = screen.getByRole('dialog', { name: 'Kovalam Spice' });
    expect(panel).not.toHaveAttribute('aria-modal');
    expect(panel).toHaveAttribute('data-static');
    expect(panel).toHaveAttribute('data-size', 'lg');
  });

  it('starts below the shared top bar, phone and desktop (xs-below-bar on its fixed layer)', () => {
    render(<Drawer isOpen onClose={() => {}} title="Supplier"><p>x</p></Drawer>);
    const layer = screen.getByRole('dialog', { name: 'Supplier' }).parentElement!;
    expect(layer.className).toMatch(/\bfixed\b/);
    expect(layer.className).toMatch(/(^|\s)xs-below-bar(\s|$)/);
  });
});
