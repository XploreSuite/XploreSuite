import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { ToolbarButton, ToolbarSearch, ToolbarSearchAction, TOOLBAR_ACTIVE } from '../toolbar';

const classes = (el: Element) => el.className.split(/\s+/);

describe('ToolbarButton', () => {
  it('is muted until active, then takes the one active look', () => {
    const { rerender } = render(<ToolbarButton label="filters"><svg /></ToolbarButton>);
    const button = screen.getByRole('button', { name: 'filters' });
    expect(classes(button)).toContain('xs-tbar-btn');
    expect(classes(button)).not.toContain(TOOLBAR_ACTIVE);
    expect(button).not.toHaveAttribute('data-active');

    rerender(<ToolbarButton label="filters" active><svg /></ToolbarButton>);
    expect(classes(button)).toContain(TOOLBAR_ACTIVE);
    expect(button).toHaveAttribute('data-active', 'true');
  });

  it('is the small library icon button', () => {
    render(<ToolbarButton label="print"><svg /></ToolbarButton>);
    const button = screen.getByRole('button', { name: 'print' });
    expect(classes(button)).toContain('xs-icon-btn');
    expect(button).toHaveAttribute('data-size', 'sm');
  });
});

describe('ToolbarSearch', () => {
  it('is the small field height like the buttons beside it', () => {
    render(<ToolbarSearch value="" onChange={() => {}} aria-label="search" />);
    const input = screen.getByRole('searchbox', { name: 'search' });
    expect(classes(input)).toContain('xs-input');
    expect(input).toHaveAttribute('data-size', 'sm');
  });

  it('shows the shortcut key while empty and the clear button once there is text', () => {
    const onClear = vi.fn();
    const { container, rerender } = render(
      <ToolbarSearch value="" onChange={() => {}} onClear={onClear} clearLabel="clear" shortcut="/" aria-label="search" />,
    );
    expect(container.querySelector('kbd')?.textContent).toBe('/');
    expect(screen.getByRole('searchbox').getAttribute('aria-keyshortcuts')).toBe('/');
    expect(screen.queryByRole('button', { name: 'clear' })).toBeNull();

    rerender(<ToolbarSearch value="anna" onChange={() => {}} onClear={onClear} clearLabel="clear" shortcut="/" aria-label="search" />);
    expect(container.querySelector('kbd')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'clear' }));
    expect(onClear).toHaveBeenCalledTimes(1);
  });

  it('keeps the clear button on an empty field when asked (a phone search row)', () => {
    render(<ToolbarSearch value="" onChange={() => {}} onClear={() => {}} clearLabel="close" alwaysShowClear aria-label="search" />);
    expect(screen.getByRole('button', { name: 'close' })).toBeTruthy();
  });

  it('keeps typed text clear of the end controls', () => {
    const { rerender } = render(<ToolbarSearch value="" onChange={() => {}} aria-label="search" />);
    const input = screen.getByRole('searchbox');
    const wrap = input.parentElement!;
    expect(wrap).toHaveAttribute('data-end', '0');

    rerender(<ToolbarSearch value="x" onChange={() => {}} onClear={() => {}} clearLabel="clear" aria-label="search" />);
    expect(wrap).toHaveAttribute('data-end', '1');

    rerender(
      <ToolbarSearch
        value="x"
        onChange={() => {}}
        onClear={() => {}}
        clearLabel="clear"
        aria-label="search"
        trailing={<ToolbarSearchAction aria-label="filters" active />}
      />,
    );
    expect(wrap).toHaveAttribute('data-end', '2');
    const filters = screen.getByRole('button', { name: 'filters' });
    expect(classes(filters)).toContain(TOOLBAR_ACTIVE);
    // Clear and the trailing control share the end slot inside the field.
    expect(filters.parentElement).toBe(screen.getByRole('button', { name: 'clear' }).parentElement);
  });
});
