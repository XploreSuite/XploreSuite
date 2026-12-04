// SPDX-License-Identifier: AGPL-3.0-only
// Select, SearchableSelect / Combobox, Calendar, DatePicker, TimePicker on the library stylesheet,
// and Field handing its label and descriptions to every kind of control.
import { useState } from 'react';
import { render, screen, fireEvent, act } from '@testing-library/react';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '../select';
import { SearchableSelect } from '../searchable-select';
import { Combobox } from '../combobox';
import { Calendar } from '../calendar';
import { DatePicker } from '../date-picker';
import { TimePicker } from '../time-field';
import { Field } from '../field';
import { Input } from '../input';
import { SearchField } from '../search-field';
import { Slider } from '../slider';
import { CheckboxField } from '../checkbox';
import { useSettingsStore } from '@/stores/settings-store';

beforeAll(() => {
  const g = globalThis as Record<string, unknown>;
  g.ResizeObserver ??= class {
    observe() {}
    unobserve() {}
    disconnect() {}
  };
  const proto = Element.prototype as unknown as Record<string, unknown>;
  proto.scrollIntoView ??= vi.fn();
  proto.hasPointerCapture ??= () => false;
  proto.setPointerCapture ??= vi.fn();
  proto.releasePointerCapture ??= vi.fn();
});

afterEach(() => useSettingsStore.setState({ timeFormat: '24h' }));

describe('Select on the library stylesheet', () => {
  it('draws the trigger as a field and the open list as the menu surface with a check on the chosen item', async () => {
    render(
      <Select defaultValue="k">
        <SelectTrigger aria-label="Deliver to">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value="k">Kovalam warehouse</SelectItem>
          <SelectItem value="v">Vizhinjam store</SelectItem>
        </SelectContent>
      </Select>,
    );
    const trigger = screen.getByRole('combobox', { name: 'Deliver to' });
    expect(trigger).toHaveClass('xs-input', 'xs-select-trigger');
    act(() => trigger.focus());
    fireEvent.keyDown(trigger, { key: 'ArrowDown' });
    const list = await screen.findByRole('listbox');
    expect(list.closest('.xs-listbox')).not.toBeNull();
    const chosen = screen.getByRole('option', { name: 'Kovalam warehouse' });
    expect(chosen).toHaveClass('xs-option');
    expect(chosen).toHaveAttribute('aria-selected', 'true');
    expect(chosen.querySelector('.xs-option-check svg')).not.toBeNull();
  });

  it('draws the compact variant without the field look', () => {
    render(
      <Select defaultValue="a">
        <SelectTrigger variant="pill" aria-label="Sort">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value="a">Newest</SelectItem>
        </SelectContent>
      </Select>,
    );
    const trigger = screen.getByRole('combobox', { name: 'Sort' });
    expect(trigger).toHaveAttribute('data-variant', 'pill');
    expect(trigger).not.toHaveClass('xs-input');
  });

  it('takes its label, hint and error from a Field', () => {
    render(
      <Field label="Unit" error="Choose the unit">
        <Select>
          <SelectTrigger>
            <SelectValue placeholder="Choose…" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="kg">Kilogram</SelectItem>
          </SelectContent>
        </Select>
      </Field>,
    );
    const trigger = screen.getByRole('combobox', { name: 'Unit' });
    expect(trigger).toHaveAccessibleDescription('Choose the unit');
    expect(trigger).toHaveAttribute('aria-invalid', 'true');
    expect(trigger).toHaveAttribute('data-placeholder');
  });
});

const SUPPLIERS = [
  { value: 'mal', label: 'Malabar Spices', hint: 'Kochi' },
  { value: 'kst', label: 'Kovalam Spice Traders', hint: 'Kovalam' },
];

describe('SearchableSelect and Combobox (one implementation)', () => {
  it('opens from the arrow keys, marks the chosen option and closes with Escape back on the button', () => {
    render(<SearchableSelect ariaLabel="Supplier" value="kst" options={SUPPLIERS} onSelect={vi.fn()} searchLabel="Search" noMatchLabel="None" />);
    const button = screen.getByRole('button', { name: 'Supplier' });
    expect(button).toHaveClass('xs-input', 'xs-select-trigger');
    act(() => button.focus());
    fireEvent.keyDown(button, { key: 'ArrowDown' });
    expect(button).toHaveAttribute('aria-expanded', 'true');
    const search = screen.getByRole('combobox', { name: 'Search' });
    expect(document.activeElement).toBe(search);
    const chosen = screen.getByRole('option', { name: /Kovalam Spice Traders/ });
    expect(chosen).toHaveAttribute('aria-selected', 'true');
    expect(chosen).toHaveAttribute('data-active');
    fireEvent.keyDown(search, { key: 'Escape' });
    expect(screen.queryByRole('listbox')).toBeNull();
    expect(document.activeElement).toBe(button);
  });

  it('stays shut while disabled', () => {
    render(<SearchableSelect ariaLabel="Supplier" value="kst" options={SUPPLIERS} onSelect={vi.fn()} searchLabel="Search" noMatchLabel="None" disabled />);
    const button = screen.getByRole('button', { name: 'Supplier' });
    expect(button).toBeDisabled();
    fireEvent.click(button);
    expect(screen.queryByRole('listbox')).toBeNull();
  });

  it('Combobox shows its placeholder, takes a Field label and error, and loads lazily on the first open only', () => {
    const onFirstOpen = vi.fn();
    render(
      <Field label="Copy to" error="Choose someone">
        <Combobox value="" onValueChange={vi.fn()} options={[{ value: 'p', label: 'Priya Menon' }]} placeholder="Choose a colleague" onFirstOpen={onFirstOpen} />
      </Field>,
    );
    const trigger = screen.getByRole('combobox', { name: 'Copy to' });
    expect(trigger).toHaveTextContent('Choose a colleague');
    expect(trigger).toHaveAttribute('data-placeholder');
    expect(trigger).toHaveAccessibleDescription('Choose someone');
    expect(trigger).toHaveAttribute('aria-invalid', 'true');
    fireEvent.click(trigger);
    fireEvent.click(trigger);
    fireEvent.click(trigger);
    expect(onFirstOpen).toHaveBeenCalledTimes(1);
  });
});

describe('Calendar look', () => {
  it('uses the library classes, marks today and the chosen day, and disables days', () => {
    const { container } = render(
      <Calendar mode="single" today={new Date(2026, 11, 4)} month={new Date(2026, 11, 1)} selected={new Date(2026, 11, 12)} disabled={{ dayOfWeek: [0] }} />,
    );
    expect(container.querySelector('[data-slot="calendar"]')).toHaveClass('xs-cal');
    expect(container.querySelector('button[data-day="2026-12-04"]')).toHaveAttribute('data-today');
    expect(container.querySelector('button[data-day="2026-12-12"]')).toHaveAttribute('data-selected-single');
    const sunday = container.querySelector('button[data-day="2026-12-06"]') as HTMLButtonElement;
    expect(sunday).toHaveAttribute('data-disabled');
    expect(container.querySelectorAll('.xs-cal-nav-btn')).toHaveLength(2);
    // No DayPicker default class names: its stylesheet is not used.
    expect(container.innerHTML).not.toMatch(/\brdp-/);
  });

  it('names each day with the number it shows as a whole word (WCAG 2.5.3), today and selected as DayPicker says them', () => {
    const { container } = render(
      <Calendar mode="single" today={new Date(2026, 11, 4)} month={new Date(2026, 11, 1)} selected={new Date(2026, 11, 12)} />,
    );
    const day = (iso: string) => container.querySelector(`button[data-day="${iso}"]`) as HTMLButtonElement;
    // English "PPPP" would say "December 30th": no ordinal, the visible "30" is a word of the name
    expect(day('2026-12-30')).toHaveAttribute('aria-label', 'Wednesday, 30 December 2026');
    expect(day('2026-12-30')).toHaveTextContent('30');
    expect(day('2026-12-04')).toHaveAttribute('aria-label', 'Today, Friday, 4 December 2026');
    expect(day('2026-12-12')).toHaveAttribute('aria-label', 'Saturday, 12 December 2026, selected');
  });

  it('keeps the locale long date when it already writes the day as a number', async () => {
    const { de } = await import('date-fns/locale');
    const { container } = render(<Calendar mode="single" locale={de} month={new Date(2026, 11, 1)} />);
    const label = container.querySelector('button[data-day="2026-12-30"]')!.getAttribute('aria-label')!;
    expect(label).toMatch(/(^|\P{L})30(\P{L}|$)/u);
    expect(label).toContain('Dezember');
  });

  it('marks a range start, middle and end', () => {
    const { container } = render(
      <Calendar mode="range" month={new Date(2026, 11, 1)} selected={{ from: new Date(2026, 11, 9), to: new Date(2026, 11, 11) }} />,
    );
    expect(container.querySelector('button[data-day="2026-12-09"]')).toHaveAttribute('data-range-start');
    expect(container.querySelector('button[data-day="2026-12-10"]')).toHaveAttribute('data-range-middle');
    expect(container.querySelector('button[data-day="2026-12-11"]')).toHaveAttribute('data-range-end');
  });

  it('DatePicker is a field-looking button with a placeholder, named and described by its Field', () => {
    render(
      <Field label="Delivery date" hint="Weekdays only">
        <DatePicker value={null} onChange={vi.fn()} format={(d) => d.toISOString()} placeholder="Pick a date" />
      </Field>,
    );
    const button = screen.getByRole('button', { name: 'Delivery date' });
    expect(button).toHaveClass('xs-input', 'xs-select-trigger');
    expect(button).toHaveAttribute('data-placeholder');
    expect(button).toHaveAccessibleDescription('Weekdays only');
  });
});

describe('TimePicker', () => {
  function Harness({ initial = '10:10' }: { initial?: string }) {
    const [v, setV] = useState(initial);
    return (
      <>
        <label htmlFor="tp">Ends</label>
        <TimePicker id="tp" value={v} onChange={setV} />
        <output data-testid="v">{v}</output>
      </>
    );
  }

  it('opens the list with Alt+Down at the next time, moves with the arrows and picks with Enter', () => {
    render(<Harness />);
    const input = screen.getByRole('combobox', { name: 'Ends' });
    expect(input).toHaveAttribute('aria-expanded', 'false');
    fireEvent.keyDown(input, { key: 'ArrowDown', altKey: true });
    expect(input).toHaveAttribute('aria-expanded', 'true');
    const list = screen.getByRole('listbox', { name: 'times' });
    expect(list.querySelectorAll('[role="option"]')).toHaveLength(48);
    const active = () => document.getElementById(input.getAttribute('aria-activedescendant')!);
    expect(active()).toHaveTextContent('10:30');
    fireEvent.keyDown(input, { key: 'ArrowDown' });
    expect(active()).toHaveTextContent('11:00');
    fireEvent.keyDown(input, { key: 'Enter' });
    expect(screen.getByTestId('v')).toHaveTextContent('11:00');
    expect(input).toHaveValue('11:00');
    expect(screen.queryByRole('listbox')).toBeNull();
  });

  it('closes with Escape without stepping the time, and the arrows step it while closed', () => {
    render(<Harness initial="09:00" />);
    const input = screen.getByRole('combobox', { name: 'Ends' });
    fireEvent.keyDown(input, { key: 'ArrowDown', altKey: true });
    fireEvent.keyDown(input, { key: 'Escape' });
    expect(screen.queryByRole('listbox')).toBeNull();
    expect(screen.getByTestId('v')).toHaveTextContent('09:00');
    fireEvent.keyDown(input, { key: 'ArrowUp' });
    expect(screen.getByTestId('v')).toHaveTextContent('09:15');
  });

  it('lists times in the 12-hour setting and a click replaces what was being typed', () => {
    useSettingsStore.setState({ timeFormat: '12h' });
    render(<Harness initial="13:00" />);
    const input = screen.getByRole('combobox', { name: 'Ends' });
    fireEvent.change(input, { target: { value: '1' } });
    fireEvent.click(screen.getByRole('button', { name: 'show_times' }));
    const option = screen.getByRole('option', { name: '2:30 PM' });
    fireEvent.click(option);
    expect(screen.getByTestId('v')).toHaveTextContent('14:30');
    expect(input).toHaveValue('2:30 PM');
  });
});

describe('Field with every kind of control', () => {
  it('names and describes text, search and slider controls', () => {
    render(
      <>
        <Field label="Reference" hint="On the quote"><Input /></Field>
        <Field label="Find" hint="Name or GSTIN"><SearchField /></Field>
        <Field label="Discount" error="Too high"><Slider defaultValue={10} /></Field>
      </>,
    );
    expect(screen.getByRole('textbox', { name: 'Reference' })).toHaveAccessibleDescription('On the quote');
    expect(screen.getByRole('searchbox', { name: 'Find' })).toHaveAccessibleDescription('Name or GSTIN');
    const slider = screen.getByRole('slider', { name: 'Discount' });
    expect(slider).toHaveAccessibleDescription('Too high');
    expect(slider).toHaveAttribute('aria-invalid', 'true');
  });

  it('names a CheckboxField by its label line and describes it with the second line', () => {
    render(<CheckboxField label="Accept the terms" description="Needed before you can send." />);
    expect(screen.getByRole('checkbox', { name: 'Accept the terms' })).toHaveAccessibleDescription('Needed before you can send.');
  });
});
