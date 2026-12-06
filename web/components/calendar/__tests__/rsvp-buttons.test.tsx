import { render, screen } from '@testing-library/react';
import { describe, it, expect, vi } from 'vitest';
import { ParticipantStatusBadge, RsvpButtons } from '../rsvp-buttons';

// "Tentative" (#eab308) and "Accepted" (#22c55e) text on white measured
// about 1.9:1 and 2.3:1, and the chosen Tentative was white on yellow. Text
// uses the darker status shades; a chosen answer gets dark text.

describe('participation status colours', () => {
  // The library Button's status tones (styles/actions.css .xs-btn[data-tone][aria-pressed]): the
  // answers are neutral secondary buttons; only the chosen one is filled in its status pair.
  it('gives each answer its status tone, none of them pressed', () => {
    render(<RsvpButtons status={null} onRespond={vi.fn()} />);
    const tones = screen.getAllByRole('button').map((b) => [b.textContent, b.getAttribute('data-tone'), b.getAttribute('aria-pressed')]);
    expect(tones).toEqual([
      ['participants.accept', 'ok', 'false'],
      ['participants.maybe', 'warn', 'false'],
      ['participants.decline', 'bad', 'false'],
    ]);
    for (const b of screen.getAllByRole('button')) {
      expect(b).toHaveAttribute('data-variant', 'secondary');
      expect(b.className).not.toMatch(/text-(success|warning|destructive)/);
    }
  });

  it('fills the chosen answer (aria-pressed) and marks it', () => {
    render(<RsvpButtons status="tentative" onRespond={vi.fn()} />);
    const maybe = screen.getByRole('button', { name: 'participants.maybe' });
    expect(maybe).toHaveAttribute('aria-pressed', 'true');
    expect(maybe).toHaveAttribute('data-tone', 'warn');
    expect(maybe.querySelector('svg')).not.toBeNull();
    expect(screen.getByRole('button', { name: 'participants.accept' })).toHaveAttribute('aria-pressed', 'false');
  });

  it('labels the buttons with what they do, not the state', () => {
    render(<RsvpButtons status={null} onRespond={vi.fn()} />);
    expect(screen.getAllByRole('button').map((b) => b.textContent)).toEqual(['participants.accept', 'participants.maybe', 'participants.decline']);
  });

  it('colours a participant\'s answer the same way', () => {
    render(<ParticipantStatusBadge status="accepted" />);
    // In plain words (pim-19): ux_pim_event.status_accepted.
    // The library Text in the readable ok tone (styles/base.css .xs-text[data-tone="ok"]).
    expect(screen.getByText('status_accepted')).toHaveAttribute('data-tone', 'ok');
  });
});
