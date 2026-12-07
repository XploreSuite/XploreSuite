// SPDX-License-Identifier: AGPL-3.0-only
import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { Textarea } from '../textarea';

describe('Textarea mono', () => {
  it('marks the field data-mono only when asked, drawn by the same .xs-input[data-mono] rule as Input', () => {
    render(
      <>
        <Textarea aria-label="public key" mono />
        <Textarea aria-label="note" />
      </>,
    );
    const key = screen.getByRole('textbox', { name: 'public key' });
    expect(key).toHaveAttribute('data-mono', '');
    expect(key).toHaveClass('xs-input');
    expect(screen.getByRole('textbox', { name: 'note' })).not.toHaveAttribute('data-mono');
  });
});
