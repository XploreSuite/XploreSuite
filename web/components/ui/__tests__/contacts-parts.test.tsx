import * as React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, it, expect, vi } from 'vitest';
import { CornerCount, FilterPanel, ListLetter, TriStateChip } from '../contacts';
import { ListRow } from '../list-row';

describe('ListLetter', () => {
  it('draws the letter of an A-Z group, hidden from screen readers (the group carries the name)', () => {
    const ref = React.createRef<HTMLDivElement>();
    render(<ListLetter ref={ref} data-testid="letter" className="sticky top-0">A</ListLetter>);
    const letter = screen.getByTestId('letter');
    expect(ref.current).toBe(letter);
    expect(letter).toHaveClass('xs-list-letter', 'sticky', 'top-0');
    expect(letter).toHaveAttribute('aria-hidden', 'true');
    expect(letter).toHaveTextContent('A');
  });
});

describe('FilterPanel', () => {
  it('is a plain strip without a label and a named group with one', () => {
    const { rerender } = render(<FilterPanel data-testid="panel">x</FilterPanel>);
    expect(screen.getByTestId('panel')).toHaveClass('xs-filter-panel');
    expect(screen.getByTestId('panel')).not.toHaveAttribute('role');
    rerender(<FilterPanel data-testid="panel" label="Filters">x</FilterPanel>);
    expect(screen.getByRole('group', { name: 'Filters' })).toBe(screen.getByTestId('panel'));
  });
});

describe('TriStateChip', () => {
  it('marks on, off and any as data-tri on a chip button and passes clicks through', () => {
    const onClick = vi.fn();
    const { rerender } = render(<TriStateChip value={true} icon={<svg data-testid="icon" />} onClick={onClick}>Has email</TriStateChip>);
    const chip = screen.getByRole('button', { name: 'Has email' });
    expect(chip).toHaveClass('xs-chip');
    expect(chip).toHaveAttribute('type', 'button');
    expect(chip).toHaveAttribute('data-tri', 'on');
    expect(screen.getByTestId('icon')).toBeInTheDocument();
    fireEvent.click(chip);
    expect(onClick).toHaveBeenCalledOnce();
    rerender(<TriStateChip value={false} onClick={onClick}>Has email</TriStateChip>);
    expect(chip).toHaveAttribute('data-tri', 'off');
    rerender(<TriStateChip value={null} onClick={onClick}>Has email</TriStateChip>);
    expect(chip).not.toHaveAttribute('data-tri');
  });
});

describe('CornerCount', () => {
  it('shows the number on the corner and leaves the name to its button', () => {
    render(
      <button type="button" aria-label="Filters">
        <CornerCount value={3} data-testid="count" />
      </button>,
    );
    const count = screen.getByTestId('count');
    expect(count).toHaveClass('xs-corner-count');
    expect(count).toHaveTextContent('3');
    expect(count).toHaveAttribute('aria-hidden', 'true');
    expect(screen.getByRole('button', { name: 'Filters' })).toBeInTheDocument();
  });
});

describe('ListRow rowRole="option"', () => {
  it('is an option of a listbox its caller manages: aria-selected, tabIndex and data-* pass through', () => {
    const onClick = vi.fn();
    render(
      <div role="listbox" aria-label="Contacts">
        <ListRow rowRole="option" layout="free" aria-selected tabIndex={0} checked data-contact-id="c1" data-menu-open onClick={onClick}>
          <span className="xs-row-from">Asha Menon</span>
        </ListRow>
        <ListRow rowRole="option" layout="free" aria-selected={false} tabIndex={-1} data-contact-id="c2">
          <span className="xs-row-from">Ravi Pillai</span>
        </ListRow>
      </div>,
    );
    const [first, second] = screen.getAllByRole('option');
    expect(first).toHaveClass('xs-row');
    expect(first.tagName).toBe('DIV');
    expect(first).toHaveAttribute('aria-selected', 'true');
    expect(first).toHaveAttribute('tabindex', '0');
    expect(first).toHaveAttribute('data-checked', '');
    expect(first).toHaveAttribute('data-menu-open');
    expect(first).toHaveAttribute('data-contact-id', 'c1');
    expect(first).toHaveAttribute('data-layout', 'free');
    expect(second).toHaveAttribute('aria-selected', 'false');
    expect(second).toHaveAttribute('tabindex', '-1');
    fireEvent.click(first);
    expect(onClick).toHaveBeenCalledOnce();
  });
});
