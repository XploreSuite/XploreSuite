import { fireEvent, render, screen } from '@testing-library/react';
import { describe, it, expect, vi } from 'vitest';
import { EventDetailPopover } from '../event-detail-popover';
import type { Calendar, CalendarEvent } from '@/lib/jmap/types';

// "Add a note…" reads like a field's placeholder lined up with the detail rows (its icon in their
// icon column, muted regular text), not a centred bold button: the library Button's row form.

vi.mock('next-intl', () => ({
  useTranslations: () => (key: string) => key,
  useLocale: () => 'en',
  useFormatter: () => ({
    dateTime: (d: Date | string) => String(d),
    relativeTime: (d: Date | string) => String(d),
    number: (n: number) => String(n),
  }),
}));

const calendar = {
  id: 'cal-1',
  name: 'Work',
  myRights: { mayWriteAll: true, mayWriteOwn: true },
} as unknown as Calendar;

const event = {
  id: 'evt-1',
  calendarIds: { 'cal-1': true },
  title: 'Team lunch',
  start: '2026-12-04T13:00:00',
  duration: 'PT1H30M',
  timeZone: 'Asia/Kolkata',
  showWithoutTime: false,
  participants: null,
  alerts: null,
} as unknown as CalendarEvent;

function renderPopover() {
  return render(
    <EventDetailPopover
      event={event}
      calendar={calendar}
      anchorRect={new DOMRect(100, 100, 50, 20)}
      pinned
      onEdit={vi.fn()}
      onDelete={vi.fn()}
      onDuplicate={vi.fn()}
      onClose={vi.fn()}
      onSaveNote={vi.fn()}
    />,
  );
}

describe('EventDetailPopover add-a-note row', () => {
  it('is a muted, start-aligned row action with its icon first', () => {
    renderPopover();
    const add = screen.getByRole('button', { name: 'detail.add_note' });
    expect(add).toHaveAttribute('data-row');
    expect(add).toHaveAttribute('data-variant', 'quiet');
    expect(add).toHaveAttribute('data-tone', 'muted');
    expect(add.firstElementChild?.tagName.toLowerCase()).toBe('svg');
    expect(add.className).not.toMatch(/justify-|w-full/);
  });

  it('opens the note field', () => {
    renderPopover();
    fireEvent.click(screen.getByRole('button', { name: 'detail.add_note' }));
    expect(screen.getByRole('textbox', { name: 'detail.add_note' })).toBeInTheDocument();
  });
});
