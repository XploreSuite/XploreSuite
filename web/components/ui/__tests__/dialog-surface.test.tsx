import { afterEach, describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { Dialog } from '../dialog';
import { ConfirmDialog } from '../confirm-dialog';

// Every dialog is drawn in the page: the web app opens no window of its own for one.

afterEach(() => {
  vi.restoreAllMocks();
});

describe('dialogs in the page', () => {
  it('a Dialog is drawn in the page, also when asked for inPage, and opens no window', () => {
    const open = vi.spyOn(window, 'open');
    const first = render(<Dialog isOpen onClose={vi.fn()} title="Choose a PIN" />);
    expect(screen.getByRole('dialog', { name: 'Choose a PIN' })).toBeTruthy();
    first.unmount();
    render(<Dialog isOpen inPage onClose={vi.fn()} title="Preview" />);
    expect(screen.getByRole('dialog', { name: 'Preview' })).toBeTruthy();
    expect(open).not.toHaveBeenCalled();
  });

  it('a plain confirm question is drawn in the page', () => {
    const open = vi.spyOn(window, 'open');
    render(<ConfirmDialog isOpen onClose={vi.fn()} onConfirm={vi.fn()} title="Delete?" message="It can't be undone." />);
    expect(screen.getByRole('alertdialog', { name: 'Delete?' })).toBeTruthy();
    expect(open).not.toHaveBeenCalled();
  });
});
