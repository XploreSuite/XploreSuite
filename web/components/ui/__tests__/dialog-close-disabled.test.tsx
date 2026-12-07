// SPDX-License-Identifier: AGPL-3.0-only
// Dialog / DialogPanel closeDisabled: while a change is being applied the close X is drawn disabled
// (keyboard and screen-reader users hear it), and Escape and an outside click do nothing.
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { Dialog, DialogPanel } from '../dialog';

describe('Dialog closeDisabled', () => {
  it('draws the X disabled and ignores Escape and an outside click, then closes again once allowed', () => {
    const onClose = vi.fn();
    const { rerender } = render(<Dialog isOpen onClose={onClose} title="Give access" closeDisabled><input aria-label="f" /></Dialog>);
    const x = screen.getByRole('button', { name: 'close' });
    expect(x).toBeDisabled();
    fireEvent.click(x);
    fireEvent.keyDown(screen.getByLabelText('f'), { key: 'Escape' });
    const backdrop = screen.getByRole('dialog').parentElement as HTMLElement;
    fireEvent.mouseDown(backdrop);
    fireEvent.click(backdrop);
    expect(onClose).not.toHaveBeenCalled();

    rerender(<Dialog isOpen onClose={onClose} title="Give access"><input aria-label="f" /></Dialog>);
    expect(screen.getByRole('button', { name: 'close' })).toBeEnabled();
    fireEvent.keyDown(screen.getByLabelText('f'), { key: 'Escape' });
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('on a bare DialogPanel only disables the X', () => {
    const onClose = vi.fn();
    render(<DialogPanel title="Give access" closeLabel="Close" onClose={onClose} closeDisabled modal={false} static />);
    const x = screen.getByRole('button', { name: 'Close' });
    expect(x).toBeDisabled();
    fireEvent.click(x);
    expect(onClose).not.toHaveBeenCalled();
  });
});
