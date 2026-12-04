// SPDX-License-Identifier: AGPL-3.0-only
import { render, screen, fireEvent } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { Slider } from '../slider';

describe('Slider', () => {
  it('is a named native range with its fill from the value', () => {
    render(<Slider label="Discount" defaultValue={15} min={0} max={30} />);
    const slider = screen.getByRole('slider', { name: 'Discount' });
    expect(slider).toHaveAttribute('type', 'range');
    expect(slider).toHaveValue('15');
    expect(slider.style.getPropertyValue('--xs-slider-fill')).toBe('50%');
  });

  it('shows and reads the formatted value, and the range ends', () => {
    render(<Slider label="Discount" defaultValue={12} max={30} showValue showRange formatValue={(v) => `${v}%`} />);
    const slider = screen.getByRole('slider', { name: 'Discount' });
    expect(slider).toHaveAttribute('aria-valuetext', '12%');
    expect(screen.getByText('12%', { selector: 'output' })).toHaveAttribute('for', slider.id);
    expect(screen.getByText('0%')).toBeInTheDocument();
    expect(screen.getByText('30%')).toBeInTheDocument();
  });

  it('hands on the new value and updates the fill', () => {
    const onValueChange = vi.fn();
    render(<Slider aria-label="Volume" defaultValue={10} onValueChange={onValueChange} />);
    const slider = screen.getByRole('slider', { name: 'Volume' });
    fireEvent.change(slider, { target: { value: '80' } });
    expect(onValueChange).toHaveBeenCalledWith(80);
    expect(slider.style.getPropertyValue('--xs-slider-fill')).toBe('80%');
  });

  it('keeps a controlled value inside min and max', () => {
    render(<Slider aria-label="Level" value={500} min={0} max={100} />);
    expect(screen.getByRole('slider')).toHaveValue('100');
  });

  it('draws one mark per step, or the given marks', () => {
    const { container, rerender } = render(<Slider aria-label="L" min={0} max={100} step={25} marks />);
    expect(container.querySelectorAll('.xs-slider-marks > span')).toHaveLength(5);
    rerender(<Slider aria-label="L" min={0} max={100} marks={[10, 50, 200]} />);
    expect(container.querySelectorAll('.xs-slider-marks > span')).toHaveLength(2);
  });

  it('is disabled', () => {
    render(<Slider aria-label="L" disabled />);
    expect(screen.getByRole('slider')).toBeDisabled();
  });
});
