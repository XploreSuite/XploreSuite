// SPDX-License-Identifier: AGPL-3.0-only
import { render, screen, fireEvent } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { OtpField } from '../otp-field';
import { Field } from '../field';

const boxes = (c: HTMLElement) => Array.from(c.querySelectorAll('.xs-otp-box'));

describe('OtpField', () => {
  it('is one named input for one-time codes, with a box per digit hidden from screen readers', () => {
    const { container } = render(<Field label="Verification code" hint="Sent by SMS"><OtpField /></Field>);
    const input = screen.getByRole('textbox', { name: 'Verification code' });
    expect(input).toHaveAttribute('autocomplete', 'one-time-code');
    expect(input).toHaveAttribute('inputmode', 'numeric');
    expect(input).toHaveAccessibleDescription('Sent by SMS');
    expect(screen.getAllByRole('textbox')).toHaveLength(1);
    expect(boxes(container)).toHaveLength(6);
    for (const b of boxes(container)) expect(b).toHaveAttribute('aria-hidden', 'true');
  });

  it('fills every box from a paste, dropping spaces and letters, and says when it is complete', () => {
    const onComplete = vi.fn();
    const { container } = render(<OtpField aria-label="Code" onComplete={onComplete} />);
    fireEvent.change(screen.getByRole('textbox'), { target: { value: '482 913x7' } });
    expect(boxes(container).map((b) => b.textContent)).toEqual(['4', '8', '2', '9', '1', '3']);
    expect(onComplete).toHaveBeenCalledWith('482913');
  });

  it('moves the focused box forward as digits come in and back on Backspace', () => {
    const onValueChange = vi.fn();
    const { container } = render(<OtpField aria-label="Code" onValueChange={onValueChange} />);
    const input = screen.getByRole('textbox');
    fireEvent.focus(input);
    expect(boxes(container)[0]).toHaveAttribute('data-active');
    fireEvent.change(input, { target: { value: '4' } });
    fireEvent.change(input, { target: { value: '48' } });
    expect(boxes(container)[2]).toHaveAttribute('data-active');
    // Backspace removes the last digit (the browser edits the one input).
    fireEvent.change(input, { target: { value: '4' } });
    expect(boxes(container)[1]).toHaveAttribute('data-active');
    expect(boxes(container)[1].textContent).toBe('');
    expect(onValueChange.mock.calls.map((c) => c[0])).toEqual(['4', '48', '4']);
    fireEvent.blur(input);
    expect(container.querySelector('[data-active]')).toBeNull();
  });

  it('marks an error and draws the disabled state', () => {
    const { container, rerender } = render(<Field label="Code" error="That code has expired"><OtpField /></Field>);
    expect(screen.getByRole('textbox')).toHaveAttribute('aria-invalid', 'true');
    expect(container.querySelector('.xs-otp')).toHaveAttribute('data-invalid');
    rerender(<OtpField aria-label="Code" disabled />);
    expect(screen.getByRole('textbox')).toBeDisabled();
  });

  it('takes letters only when alphanumeric', () => {
    const { container } = render(<OtpField aria-label="Backup code" length={4} alphanumeric />);
    fireEvent.change(screen.getByRole('textbox'), { target: { value: 'ab-12' } });
    expect(boxes(container).map((b) => b.textContent)).toEqual(['A', 'B', '1', '2']);
  });
});
