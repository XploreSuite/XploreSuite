// SPDX-License-Identifier: AGPL-3.0-only
import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { useState } from 'react';
import { ColorWell, SwatchPicker, type SwatchOption } from '../swatch-picker';

const ROWS: SwatchOption[][] = [
  [{ value: 'red', label: 'Red', paletteClassName: 'bg-red-500' }, { value: 'blue', label: 'Blue', paletteClassName: 'bg-blue-500' }],
  [{ value: '#00ff00', label: 'Green', color: '#00ff00' }],
];

function Harness({ initial = 'blue', onChange, followFocus }: { initial?: string; onChange?: (v: string) => void; followFocus?: boolean }) {
  const [value, setValue] = useState(initial);
  return <SwatchPicker label="Colour" rows={ROWS} value={value} followFocus={followFocus} onChange={(v) => { setValue(v); onChange?.(v); }} />;
}

describe('SwatchPicker', () => {
  it('is a named radio group with the chosen swatch checked and the only tab stop', () => {
    render(<Harness />);
    expect(screen.getByRole('radiogroup', { name: 'Colour' })).toBeInTheDocument();
    const radios = screen.getAllByRole('radio');
    expect(radios.map((r) => r.getAttribute('aria-label'))).toEqual(['Red', 'Blue', 'Green']);
    expect(screen.getByRole('radio', { name: 'Blue' })).toHaveAttribute('aria-checked', 'true');
    expect(radios.map((r) => r.tabIndex)).toEqual([-1, 0, -1]);
  });

  it('draws the palette class or the colour value as data, never a class of its own', () => {
    render(<Harness />);
    const dot = screen.getByRole('radio', { name: 'Red' }).querySelector('.xs-dot')!;
    expect(dot).toHaveClass('bg-red-500');
    const green = screen.getByRole('radio', { name: 'Green' }).querySelector('.xs-dot') as HTMLElement;
    expect(green.style.getPropertyValue('--xs-swatch')).toBe('#00ff00');
  });

  it('chooses on click, and the arrows, Home and End move and choose across rows, wrapping', () => {
    const onChange = vi.fn();
    render(<Harness onChange={onChange} />);
    fireEvent.click(screen.getByRole('radio', { name: 'Red' }));
    expect(onChange).toHaveBeenLastCalledWith('red');
    fireEvent.keyDown(screen.getByRole('radio', { name: 'Red' }), { key: 'ArrowLeft' });
    expect(onChange).toHaveBeenLastCalledWith('#00ff00');
    expect(document.activeElement).toBe(screen.getByRole('radio', { name: 'Green' }));
    fireEvent.keyDown(document.activeElement!, { key: 'ArrowDown' });
    expect(onChange).toHaveBeenLastCalledWith('red');
    fireEvent.keyDown(document.activeElement!, { key: 'End' });
    expect(onChange).toHaveBeenLastCalledWith('#00ff00');
    fireEvent.keyDown(document.activeElement!, { key: 'Home' });
    expect(onChange).toHaveBeenLastCalledWith('red');
    expect(screen.getByRole('radio', { name: 'Red' })).toHaveAttribute('aria-checked', 'true');
  });

  it('by default the arrow chooses as it moves: one onChange per arrow', () => {
    const onChange = vi.fn();
    render(<Harness onChange={onChange} />);
    fireEvent.keyDown(screen.getByRole('radio', { name: 'Blue' }), { key: 'ArrowRight' });
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(onChange).toHaveBeenLastCalledWith('#00ff00');
    expect(screen.getByRole('radio', { name: 'Green' })).toHaveAttribute('aria-checked', 'true');
  });

  it('with followFocus={false} the arrows move the focus only, and Enter, Space or a click choose', () => {
    const onChange = vi.fn();
    render(<Harness onChange={onChange} followFocus={false} />);
    fireEvent.keyDown(screen.getByRole('radio', { name: 'Blue' }), { key: 'ArrowRight' });
    expect(document.activeElement).toBe(screen.getByRole('radio', { name: 'Green' }));
    fireEvent.keyDown(document.activeElement!, { key: 'ArrowLeft' });
    fireEvent.keyDown(document.activeElement!, { key: 'Home' });
    expect(document.activeElement).toBe(screen.getByRole('radio', { name: 'Red' }));
    expect(onChange).not.toHaveBeenCalled();
    expect(screen.getByRole('radio', { name: 'Blue' })).toHaveAttribute('aria-checked', 'true');

    fireEvent.keyDown(document.activeElement!, { key: 'Enter' });
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(onChange).toHaveBeenLastCalledWith('red');
    expect(screen.getByRole('radio', { name: 'Red' })).toHaveAttribute('aria-checked', 'true');

    fireEvent.keyDown(screen.getByRole('radio', { name: 'Red' }), { key: 'End' });
    fireEvent.keyDown(document.activeElement!, { key: ' ' });
    expect(onChange).toHaveBeenCalledTimes(2);
    expect(onChange).toHaveBeenLastCalledWith('#00ff00');

    fireEvent.click(screen.getByRole('radio', { name: 'Blue' }));
    expect(onChange).toHaveBeenCalledTimes(3);
    expect(onChange).toHaveBeenLastCalledWith('blue');
  });

  it('with a value of its own (a custom code) checks none and keeps the first swatch reachable', () => {
    render(<Harness initial="#123456" />);
    const radios = screen.getAllByRole('radio');
    expect(radios.every((r) => r.getAttribute('aria-checked') === 'false')).toBe(true);
    expect(radios[0].tabIndex).toBe(0);
  });
});

describe('ColorWell', () => {
  it('is a native colour input drawn as the library well', () => {
    render(<ColorWell aria-label="Pick" defaultValue="#ff0000" />);
    const well = screen.getByLabelText('Pick');
    expect(well).toHaveAttribute('type', 'color');
    expect(well).toHaveClass('xs-color-well');
  });
});
