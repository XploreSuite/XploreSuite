// SPDX-License-Identifier: AGPL-3.0-only
import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { CopyInput } from '../copy-input';
import { Field } from '../field';

describe('CopyInput', () => {
  it('is a read-only field named by its Field, with a named Copy button in the trail slot', () => {
    const onCopy = vi.fn();
    render(
      <Field label="IMAP server" hint="Port 993">
        <CopyInput value="imap.example.org" copied={false} onCopy={onCopy} copyLabel="Copy IMAP server" copiedLabel="Copied" />
      </Field>,
    );
    const input = screen.getByLabelText('IMAP server');
    expect(input).toHaveValue('imap.example.org');
    expect(input).toHaveAttribute('readonly');
    expect(input).toHaveAttribute('dir', 'ltr');
    expect(input).toHaveAccessibleDescription('Port 993');
    const button = screen.getByRole('button', { name: 'Copy IMAP server' });
    expect(button.closest('[data-slot="trail"]')?.parentElement).toHaveAttribute('data-has-trail');
    fireEvent.click(button);
    expect(onCopy).toHaveBeenCalledOnce();
    expect(screen.getByRole('status')).toHaveTextContent('');
  });

  it('while copied, reads "Copied" out, so the tick is not the only sign', () => {
    render(<CopyInput aria-label="User" value="alice" copied onCopy={() => {}} copyLabel="Copy user" copiedLabel="Copied" />);
    expect(screen.getByRole('status')).toHaveTextContent('Copied');
    expect(screen.getByRole('button', { name: 'Copy user' })).toBeInTheDocument();
  });
});
