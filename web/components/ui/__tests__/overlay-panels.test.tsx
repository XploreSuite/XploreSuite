import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { MenuPanel, MenuPanelItem, MenuPanelLabel, MenuPanelSeparator } from '../dropdown-menu';
import { DialogPanel } from '../dialog';
import { ToastView, ToastItem } from '../toast';
import { PopoverPanel } from '../popover';
import { TooltipPanel } from '../tooltip';

describe('MenuPanel (a menu drawn open in place)', () => {
  it('has menu roles, check and radio states, a submenu entry and a disabled row', () => {
    const onClick = vi.fn();
    render(
      <MenuPanel label="View">
        <MenuPanelLabel>Show</MenuPanelLabel>
        <MenuPanelItem kind="checkbox" checked>Reading pane</MenuPanelItem>
        <MenuPanelItem kind="radio" checked={false}>Oldest first</MenuPanelItem>
        <MenuPanelItem submenu open>Move to</MenuPanelItem>
        <MenuPanelSeparator />
        <MenuPanelItem danger onClick={onClick} shortcut="Del">Delete</MenuPanelItem>
        <MenuPanelItem disabled>Print</MenuPanelItem>
      </MenuPanel>,
    );
    expect(screen.getByRole('menu', { name: 'View' })).toHaveClass('xs-menu');
    expect(screen.getByRole('menuitemcheckbox', { name: 'Reading pane' })).toHaveAttribute('aria-checked', 'true');
    expect(screen.getByRole('menuitemradio', { name: 'Oldest first' })).toHaveAttribute('aria-checked', 'false');
    const sub = screen.getByRole('menuitem', { name: 'Move to' });
    expect(sub).toHaveAttribute('aria-haspopup', 'menu');
    expect(sub).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByRole('separator')).toHaveClass('xs-menu-sep');
    const del = screen.getByRole('menuitem', { name: /Delete/ });
    expect(del).toHaveAttribute('data-variant', 'danger');
    fireEvent.click(del);
    expect(onClick).toHaveBeenCalledTimes(1);
    expect(screen.getByRole('menuitem', { name: 'Print' })).toBeDisabled();
  });
});

describe('DialogPanel', () => {
  it('is the dialog card: title, description, footer, size and the close button', () => {
    const onClose = vi.fn();
    render(<DialogPanel title="Send counter-offer?" description="To Malabar Estates" size="sm" onClose={onClose} footer={<button type="button">Send</button>} />);
    const dialog = screen.getByRole('dialog', { name: 'Send counter-offer?' });
    expect(dialog).toHaveClass('xs-dialog', 'max-w-sm');
    expect(dialog).toHaveAttribute('aria-modal', 'true');
    expect(dialog).toHaveAccessibleDescription('To Malabar Estates');
    fireEvent.click(screen.getByRole('button', { name: 'Close' }));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('is not modal when drawn in a page, and keeps a caller width class', () => {
    render(<DialogPanel modal={false} static showClose={false} title="T" className="max-w-4xl" />);
    const dialog = screen.getByRole('dialog', { name: 'T' });
    expect(dialog).not.toHaveAttribute('aria-modal');
    expect(dialog).toHaveClass('max-w-4xl');
    expect(dialog).not.toHaveClass('max-w-[420px]');
    expect(screen.queryByRole('button')).toBeNull();
  });
});

describe('Toast look', () => {
  it('carries its type and state; only errors and warnings have a mark', () => {
    const { container, rerender } = render(<ToastView toast={{ type: 'success', title: 'Quote accepted', duration: 0 }} />);
    const card = container.querySelector('.xs-toast') as HTMLElement;
    expect(card).toHaveAttribute('data-type', 'success');
    expect(card).toHaveAttribute('data-state', 'open');
    expect(card.querySelector('.xs-toast-mark')).toBeNull();
    rerender(<ToastView toast={{ type: 'error', title: 'Could not send', duration: 0 }} />);
    expect(container.querySelector('.xs-toast-mark')).not.toBeNull();
  });

  it('runs its Undo and closes', () => {
    vi.useFakeTimers();
    const undo = vi.fn();
    const onClose = vi.fn();
    render(<ToastItem onClose={onClose} toast={{ id: 'u', type: 'success', title: 'Archived', duration: 5000, action: { label: 'Undo', onClick: undo } }} />);
    fireEvent.click(screen.getByRole('button', { name: 'Undo' }));
    expect(undo).toHaveBeenCalledTimes(1);
    expect(document.querySelector('.xs-toast')).toHaveAttribute('data-state', 'closed');
    vi.advanceTimersByTime(300);
    expect(onClose).toHaveBeenCalledWith('u');
    vi.useRealTimers();
  });

  it('holds the countdown in a ToastView', () => {
    const { container } = render(<ToastView toast={{ type: 'info', title: 'Held', duration: 5000 }} />);
    const fill = container.querySelector('.xs-toast-fill[data-countdown]') as HTMLElement;
    expect(fill.style.animationPlayState).toBe('paused');
  });
});

describe('PopoverPanel, TooltipPanel', () => {
  it('draw the popover and tooltip looks in place', () => {
    render(
      <>
        <PopoverPanel aria-label="Rate">x</PopoverPanel>
        <TooltipPanel>Archive (E)</TooltipPanel>
      </>,
    );
    expect(screen.getByRole('dialog', { name: 'Rate' })).toHaveClass('xs-popover');
    expect(screen.getByRole('tooltip')).toHaveClass('xs-tooltip');
  });
});
