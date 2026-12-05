import { afterEach, describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { RecurrenceScopeDialog } from '@/components/calendar/recurrence-scope-dialog';

// Modals that draw their own overlay instead of using Dialog (ModalWindow) stay over the
// page: the web app opens no window of its own for them.

afterEach(() => {
  vi.restoreAllMocks();
});

describe('modals with their own overlay', () => {
  it('stay over the page and open no window', () => {
    const open = vi.spyOn(window, 'open');
    render(<RecurrenceScopeDialog isOpen actionType="edit" onSelect={vi.fn()} onClose={vi.fn()} />);
    expect(screen.getByRole('dialog')).toBeTruthy();
    expect(open).not.toHaveBeenCalled();
  });
});
