import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { ModalWindow } from '../dialog-surface';
import { RecurrenceScopeDialog } from '@/components/calendar/recurrence-scope-dialog';

// Modals that draw their own overlay instead of using Dialog (ModalWindow): the overlay
// is drawn as the modal wrote it, over the page.

describe('modals with their own overlay', () => {
  it('draw their overlay over the page', () => {
    render(<RecurrenceScopeDialog isOpen actionType="edit" onSelect={vi.fn()} onClose={vi.fn()} />);
    const dialog = screen.getByRole('dialog');
    expect(document.body.contains(dialog)).toBe(true);
  });

  it('show what they are given while open, and nothing once closed', () => {
    const { rerender } = render(<ModalWindow><div role="dialog" aria-label="Pick" /></ModalWindow>);
    expect(screen.getByRole('dialog', { name: 'Pick' })).toBeTruthy();

    rerender(<ModalWindow open={false}><div role="dialog" aria-label="Pick" /></ModalWindow>);
    expect(screen.queryByRole('dialog')).toBeNull();
  });
});
