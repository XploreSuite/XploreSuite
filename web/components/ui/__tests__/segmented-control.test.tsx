import * as React from 'react';
import { render, screen, fireEvent } from '@testing-library/react';
import { describe, it, expect, vi } from 'vitest';
import { SegmentedControl } from '../segmented-control';

const OPTIONS = [
  { value: 'day', label: 'Day' },
  { value: 'week', label: 'Week' },
  { value: 'month', label: 'Month', disabled: true },
  { value: 'year', label: 'Year' },
];

describe('SegmentedControl', () => {
  it('is a named radio group with one checked option and one tab stop', () => {
    render(<SegmentedControl aria-label="View" options={OPTIONS} defaultValue="week" />);
    const group = screen.getByRole('radiogroup', { name: 'View' });
    expect(group).toHaveClass('xs-seg');
    const radios = screen.getAllByRole('radio');
    expect(radios).toHaveLength(4);
    expect(screen.getByRole('radio', { name: 'Week' })).toHaveAttribute('aria-checked', 'true');
    expect(radios.filter((r) => r.tabIndex === 0)).toEqual([screen.getByRole('radio', { name: 'Week' })]);
  });

  it('chooses on click (uncontrolled) and reports the value', () => {
    const onValueChange = vi.fn();
    render(<SegmentedControl aria-label="View" options={OPTIONS} defaultValue="day" onValueChange={onValueChange} />);
    fireEvent.click(screen.getByRole('radio', { name: 'Year' }));
    expect(onValueChange).toHaveBeenCalledWith('year');
    expect(screen.getByRole('radio', { name: 'Year' })).toHaveAttribute('aria-checked', 'true');
  });

  it('stays on the given value when controlled', () => {
    const onValueChange = vi.fn();
    render(<SegmentedControl aria-label="View" options={OPTIONS} value="day" onValueChange={onValueChange} />);
    fireEvent.click(screen.getByRole('radio', { name: 'Week' }));
    expect(onValueChange).toHaveBeenCalledWith('week');
    expect(screen.getByRole('radio', { name: 'Day' })).toHaveAttribute('aria-checked', 'true');
  });

  it('moves and chooses with the arrow keys, skipping disabled options, wrapping, Home and End', () => {
    const onValueChange = vi.fn();
    render(<SegmentedControl aria-label="View" options={OPTIONS} defaultValue="week" onValueChange={onValueChange} />);
    const week = screen.getByRole('radio', { name: 'Week' });
    week.focus();
    fireEvent.keyDown(week, { key: 'ArrowRight' });
    expect(onValueChange).toHaveBeenLastCalledWith('year');
    expect(screen.getByRole('radio', { name: 'Year' })).toHaveFocus();
    fireEvent.keyDown(screen.getByRole('radio', { name: 'Year' }), { key: 'ArrowRight' });
    expect(onValueChange).toHaveBeenLastCalledWith('day');
    fireEvent.keyDown(screen.getByRole('radio', { name: 'Day' }), { key: 'End' });
    expect(onValueChange).toHaveBeenLastCalledWith('year');
    fireEvent.keyDown(screen.getByRole('radio', { name: 'Year' }), { key: 'Home' });
    expect(onValueChange).toHaveBeenLastCalledWith('day');
    fireEvent.keyDown(screen.getByRole('radio', { name: 'Day' }), { key: 'ArrowLeft' });
    expect(onValueChange).toHaveBeenLastCalledWith('year');
    expect(screen.getByRole('radio', { name: 'Month' })).toBeDisabled();
  });

  it('does nothing while disabled', () => {
    const onValueChange = vi.fn();
    render(<SegmentedControl aria-label="Mode" options={OPTIONS} value="day" disabled onValueChange={onValueChange} />);
    expect(screen.getByRole('radiogroup')).toHaveAttribute('aria-disabled', 'true');
    for (const r of screen.getAllByRole('radio')) expect(r).toBeDisabled();
    fireEvent.click(screen.getByRole('radio', { name: 'Week' }));
    fireEvent.keyDown(screen.getByRole('radio', { name: 'Day' }), { key: 'ArrowRight' });
    expect(onValueChange).not.toHaveBeenCalled();
  });

  it('names icon-only options by their label and carries size and block', () => {
    render(
      <SegmentedControl
        aria-label="Layout"
        size="sm"
        block
        options={[
          { value: 'list', label: 'List', icon: <svg />, iconOnly: true },
          { value: 'grid', label: 'Grid', icon: <svg />, iconOnly: true },
        ]}
      />,
    );
    expect(screen.getByRole('radio', { name: 'Grid' })).toHaveAttribute('title', 'Grid');
    const group = screen.getByRole('radiogroup');
    expect(group).toHaveAttribute('data-size', 'sm');
    expect(group).toHaveAttribute('data-block');
  });

  it('block="fit" fills the row with options sized to their labels', () => {
    render(<SegmentedControl aria-label="View" block="fit" defaultValue="day" options={OPTIONS} />);
    expect(screen.getByRole('radiogroup')).toHaveAttribute('data-block', 'fit');
  });

  it('block (true) keeps equal shares', () => {
    render(<SegmentedControl aria-label="View" block defaultValue="day" options={OPTIONS} />);
    expect(screen.getByRole('radiogroup')).toHaveAttribute('data-block', '');
  });

  it('columns lays the options in a grid and keeps the arrows in reading order', () => {
    const corners = [
      { value: 'top-left', label: 'Top left' },
      { value: 'top-right', label: 'Top right' },
      { value: 'bottom-left', label: 'Bottom left' },
      { value: 'bottom-right', label: 'Bottom right' },
    ];
    const onValueChange = vi.fn();
    render(<SegmentedControl aria-label="Corner" columns={2} defaultValue="top-right" options={corners} onValueChange={onValueChange} />);
    const group = screen.getByRole('radiogroup', { name: 'Corner' });
    expect(group).toHaveAttribute('data-columns', '2');
    expect(group.style.getPropertyValue('--xs-seg-cols')).toBe('2');
    expect(screen.getAllByRole('radio').map((r) => r.textContent)).toEqual(['Top left', 'Top right', 'Bottom left', 'Bottom right']);
    const topRight = screen.getByRole('radio', { name: 'Top right' });
    topRight.focus();
    fireEvent.keyDown(topRight, { key: 'ArrowRight' });
    expect(onValueChange).toHaveBeenLastCalledWith('bottom-left');
    expect(screen.getByRole('radio', { name: 'Bottom left' })).toHaveFocus();
    fireEvent.keyDown(screen.getByRole('radio', { name: 'Bottom left' }), { key: 'ArrowUp' });
    expect(onValueChange).toHaveBeenLastCalledWith('top-right');
  });

  it('one column or none leaves the row layout alone', () => {
    render(<SegmentedControl aria-label="View" defaultValue="day" options={OPTIONS} />);
    expect(screen.getByRole('radiogroup')).not.toHaveAttribute('data-columns');
  });
});
