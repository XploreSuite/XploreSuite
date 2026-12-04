// SPDX-License-Identifier: AGPL-3.0-only
import { render, screen, fireEvent } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { RadioGroup, Radio } from '../radio-group';

function Payment(props: Partial<React.ComponentProps<typeof RadioGroup>>) {
  return (
    <RadioGroup label="Payment" defaultValue="bank" {...props}>
      <Radio value="bank" label="Bank transfer" />
      <Radio value="upi" label="UPI" description="Paid on delivery" />
      <Radio value="cheque" label="Cheque" disabled />
      <Radio value="cash" label="Cash" />
    </RadioGroup>
  );
}

describe('RadioGroup', () => {
  it('is a fieldset named by its legend with native radios sharing one name', () => {
    render(<Payment />);
    const group = screen.getByRole('group', { name: 'Payment' });
    expect(group.tagName).toBe('FIELDSET');
    const radios = screen.getAllByRole('radio');
    expect(radios).toHaveLength(4);
    expect(new Set(radios.map((r) => (r as HTMLInputElement).name)).size).toBe(1);
    expect(screen.getByRole('radio', { name: 'Bank transfer' })).toBeChecked();
  });

  it('ties a description to its radio', () => {
    render(<Payment />);
    expect(screen.getByRole('radio', { name: 'UPI' })).toHaveAccessibleDescription('Paid on delivery');
  });

  it('moves and chooses with the arrow keys, skipping disabled radios and wrapping', () => {
    const onValueChange = vi.fn();
    render(<Payment onValueChange={onValueChange} />);
    const bank = screen.getByRole('radio', { name: 'Bank transfer' });
    bank.focus();
    fireEvent.keyDown(bank, { key: 'ArrowDown' });
    expect(onValueChange).toHaveBeenLastCalledWith('upi');
    expect(document.activeElement).toBe(screen.getByRole('radio', { name: /UPI/ }));
    fireEvent.keyDown(document.activeElement!, { key: 'ArrowRight' });
    expect(onValueChange).toHaveBeenLastCalledWith('cash');
    fireEvent.keyDown(document.activeElement!, { key: 'ArrowDown' });
    expect(onValueChange).toHaveBeenLastCalledWith('bank');
    fireEvent.keyDown(document.activeElement!, { key: 'ArrowUp' });
    expect(onValueChange).toHaveBeenLastCalledWith('cash');
    expect(screen.getByRole('radio', { name: 'Cash' })).toBeChecked();
  });

  it('chooses on click and works controlled', () => {
    const onValueChange = vi.fn();
    const { rerender } = render(<Payment value="bank" onValueChange={onValueChange} />);
    fireEvent.click(screen.getByRole('radio', { name: 'Cash' }));
    expect(onValueChange).toHaveBeenCalledWith('cash');
    // Controlled: the caller decides.
    expect(screen.getByRole('radio', { name: 'Bank transfer' })).toBeChecked();
    rerender(<Payment value="cash" onValueChange={onValueChange} />);
    expect(screen.getByRole('radio', { name: 'Cash' })).toBeChecked();
  });

  it('describes the group with its hint, and with the error instead when there is one', () => {
    const { rerender } = render(<Payment hint="Paid within 7 days" />);
    expect(screen.getByRole('group')).toHaveAccessibleDescription('Paid within 7 days');
    rerender(<Payment hint="Paid within 7 days" error="Choose how to pay" required />);
    expect(screen.getByRole('group')).toHaveAccessibleDescription('Choose how to pay');
    expect(screen.getByRole('alert')).toHaveTextContent('Choose how to pay');
    for (const r of screen.getAllByRole('radio').filter((x) => !(x as HTMLInputElement).disabled)) {
      expect(r).toHaveAttribute('aria-invalid', 'true');
      expect(r).toBeRequired();
    }
  });

  it('disables every radio when the group is disabled', () => {
    render(<Payment disabled />);
    for (const r of screen.getAllByRole('radio')) expect(r).toBeDisabled();
  });

  it('draws card options and the orientation as data attributes', () => {
    render(<Payment variant="card" orientation="horizontal" />);
    const group = screen.getByRole('group');
    expect(group).toHaveAttribute('data-variant', 'card');
    expect(group).toHaveAttribute('data-orientation', 'horizontal');
    expect(screen.getByRole('radio', { name: 'Cash' }).closest('label')).toHaveClass('xs-radio-card');
  });
});
