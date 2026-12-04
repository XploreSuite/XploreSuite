import * as React from 'react';
import { render, screen, fireEvent } from '@testing-library/react';
import { describe, it, expect, vi } from 'vitest';
import { Pagination, pageTokens } from '../pagination';

describe('pageTokens', () => {
  it('lists every page when they fit', () => {
    expect(pageTokens(2, 5)).toEqual([1, 2, 3, 4, 5]);
  });
  it('puts gaps around the current page', () => {
    expect(pageTokens(1, 25)).toEqual([1, 2, 3, 4, 5, 'gap-end', 25]);
    expect(pageTokens(13, 25)).toEqual([1, 'gap-start', 12, 13, 14, 'gap-end', 25]);
    expect(pageTokens(25, 25)).toEqual([1, 'gap-start', 21, 22, 23, 24, 25]);
  });
  it('is empty without pages', () => {
    expect(pageTokens(1, 0)).toEqual([]);
  });
});

describe('Pagination', () => {
  it('shows the range, marks the current page and names every button', () => {
    render(<Pagination page={1} pageSize={50} total={1248} onPageChange={() => {}} locale="en-IN" />);
    expect(screen.getByRole('navigation', { name: 'Pagination' })).toHaveClass('xs-pager');
    expect(screen.getByText(/of 1,248/)).toBeInTheDocument();
    expect(screen.getByText('1–50')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Page 1' })).toHaveAttribute('aria-current', 'page');
    expect(screen.getByRole('button', { name: 'Page 25' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Previous page' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Next page' })).toBeEnabled();
  });

  it('goes to a page, the next and the previous one', () => {
    const onPageChange = vi.fn();
    render(<Pagination page={3} pageSize={50} total={1248} onPageChange={onPageChange} />);
    fireEvent.click(screen.getByRole('button', { name: 'Page 4' }));
    expect(onPageChange).toHaveBeenLastCalledWith(4);
    fireEvent.click(screen.getByRole('button', { name: 'Next page' }));
    expect(onPageChange).toHaveBeenLastCalledWith(4);
    fireEvent.click(screen.getByRole('button', { name: 'Previous page' }));
    expect(onPageChange).toHaveBeenLastCalledWith(2);
    onPageChange.mockClear();
    fireEvent.click(screen.getByRole('button', { name: 'Page 3' }));
    expect(onPageChange).not.toHaveBeenCalled();
  });

  it('disables Next on the last page and everything when disabled', () => {
    const onPageChange = vi.fn();
    const { rerender } = render(<Pagination page={25} pageSize={50} total={1248} onPageChange={onPageChange} />);
    expect(screen.getByRole('button', { name: 'Next page' })).toBeDisabled();
    expect(screen.getByText('1,201–1,248')).toBeInTheDocument();
    rerender(<Pagination page={5} pageSize={50} total={1248} onPageChange={onPageChange} disabled />);
    fireEvent.click(screen.getByRole('button', { name: 'Page 4' }));
    expect(onPageChange).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: 'Next page' })).toBeDisabled();
  });

  it('changes the page size', () => {
    const onPageSizeChange = vi.fn();
    render(<Pagination page={1} pageSize={50} total={500} onPageChange={() => {}} pageSizeOptions={[25, 50, 100]} onPageSizeChange={onPageSizeChange} />);
    fireEvent.change(screen.getByLabelText('Rows per page'), { target: { value: '100' } });
    expect(onPageSizeChange).toHaveBeenCalledWith(100);
  });

  it('compact: page of count, busy, empty', () => {
    const { rerender } = render(<Pagination page={7} pageSize={50} total={1248} onPageChange={() => {}} compact busy />);
    expect(screen.getByText('Page 7 of 25')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Page 7' })).toBeNull();
    expect(screen.getByRole('navigation')).toHaveAttribute('aria-busy', 'true');
    rerender(<Pagination page={1} pageSize={50} total={0} onPageChange={() => {}} />);
    expect(screen.getByText('No items')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Next page' })).toBeDisabled();
  });
});
