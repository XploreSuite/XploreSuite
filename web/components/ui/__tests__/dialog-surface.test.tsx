import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { Dialog } from '../dialog';
import { ConfirmDialog } from '../confirm-dialog';

// Every dialog is drawn in the page, on <body> over its scrim.

describe('dialogs in the page', () => {
  it('a Dialog is drawn on the page\'s body, also when asked for inPage', () => {
    const first = render(<Dialog isOpen onClose={vi.fn()} title="Choose a PIN" />);
    const dialog = screen.getByRole('dialog', { name: 'Choose a PIN' });
    expect(dialog.closest('.xs-scrim')?.parentElement).toBe(document.body);
    first.unmount();
    render(<Dialog isOpen inPage onClose={vi.fn()} title="Preview" />);
    expect(screen.getByRole('dialog', { name: 'Preview' }).closest('.xs-scrim')?.parentElement).toBe(document.body);
  });

  it('a plain confirm question is drawn in the page', () => {
    render(<ConfirmDialog isOpen onClose={vi.fn()} onConfirm={vi.fn()} title="Delete?" message="It can't be undone." />);
    expect(screen.getByRole('alertdialog', { name: 'Delete?' }).closest('.xs-scrim')?.parentElement).toBe(document.body);
  });
});
