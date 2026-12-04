// SPDX-License-Identifier: AGPL-3.0-only
import { useState } from 'react';
import { render, screen, fireEvent } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { SearchField } from '../search-field';

describe('SearchField', () => {
  it('is a named search box with a magnifier and the library field look', () => {
    render(<SearchField aria-label="Search invoices" placeholder="Search invoices" />);
    const box = screen.getByRole('searchbox', { name: 'Search invoices' });
    expect(box).toHaveAttribute('type', 'search');
    expect(box).toHaveClass('xs-input');
    expect(box.closest('.xs-search')).not.toBeNull();
  });

  it('shows the shortcut hint only while empty and the clear button only with text', () => {
    render(<SearchField aria-label="Search" shortcut="/" />);
    expect(screen.getByText('/')).toHaveAttribute('aria-hidden', 'true');
    expect(screen.queryByRole('button', { name: 'clear_search' })).toBeNull();
    fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'cardamom' } });
    expect(screen.queryByText('/')).toBeNull();
    expect(screen.getByRole('button', { name: 'clear_search' })).toBeInTheDocument();
  });

  it('clears with the button, keeps focus in the field and tells the caller', () => {
    const onValueChange = vi.fn();
    const onClear = vi.fn();
    render(<SearchField aria-label="Search" defaultValue="cardamom" onValueChange={onValueChange} onClear={onClear} />);
    fireEvent.click(screen.getByRole('button', { name: 'clear_search' }));
    expect(screen.getByRole('searchbox')).toHaveValue('');
    expect(onValueChange).toHaveBeenLastCalledWith('');
    expect(onClear).toHaveBeenCalledTimes(1);
    expect(document.activeElement).toBe(screen.getByRole('searchbox'));
  });

  it('clears with Escape without letting it reach a dialog; an empty field lets Escape through', () => {
    const outer = vi.fn();
    render(
      <div onKeyDown={outer}>
        <SearchField aria-label="Search" defaultValue="pepper" />
      </div>,
    );
    const box = screen.getByRole('searchbox');
    fireEvent.keyDown(box, { key: 'Escape' });
    expect(box).toHaveValue('');
    expect(outer).not.toHaveBeenCalled();
    fireEvent.keyDown(box, { key: 'Escape' });
    expect(outer).toHaveBeenCalledTimes(1);
  });

  it('works controlled', () => {
    function Harness() {
      const [q, setQ] = useState('ka');
      return <><SearchField aria-label="Search" value={q} onValueChange={setQ} /><output>{q}</output></>;
    }
    render(<Harness />);
    fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'kayam' } });
    expect(screen.getByText('kayam', { selector: 'output' })).toBeInTheDocument();
  });

  it('has no clear button while disabled', () => {
    render(<SearchField aria-label="Search" defaultValue="x" disabled />);
    expect(screen.getByRole('searchbox')).toBeDisabled();
    expect(screen.queryByRole('button')).toBeNull();
  });
});
