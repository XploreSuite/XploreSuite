import * as React from 'react';
import { render, screen, within } from '@testing-library/react';
import { describe, it, expect, vi } from 'vitest';
import { Breadcrumb } from '../breadcrumb';

const items = [
  { label: 'Files', href: '/files' },
  { label: 'Kovalam Spice', href: '/files/ks' },
  { label: 'Accounts', href: '/files/ks/accounts' },
  { label: 'Invoices', href: '/files/ks/accounts/invoices' },
  { label: '2026-27', href: '/files/ks/accounts/invoices/2026' },
  { label: 'December' },
];

describe('Breadcrumb', () => {
  it('is a named navigation landmark with an ordered list, the last item the current page', () => {
    render(<Breadcrumb items={items.slice(0, 3).concat([{ label: 'Invoices' }])} aria-label="Folder" />);
    const nav = screen.getByRole('navigation', { name: 'Folder' });
    expect(nav).toHaveClass('xs-crumbs');
    const list = within(nav).getByRole('list');
    expect(list.tagName).toBe('OL');
    expect(within(list).getAllByRole('listitem')).toHaveLength(4);
    const current = screen.getByText('Invoices').closest('[aria-current]');
    expect(current).toHaveAttribute('aria-current', 'page');
    expect(current?.tagName).not.toBe('A');
    expect(screen.getByRole('link', { name: 'Kovalam Spice' })).toHaveAttribute('href', '/files/ks');
  });

  it('collapses the middle into a named menu button beyond maxItems', () => {
    render(<Breadcrumb items={items} maxItems={4} />);
    expect(screen.getByRole('link', { name: 'Files' })).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Accounts' })).toBeNull();
    expect(screen.getByRole('link', { name: '2026-27' })).toBeInTheDocument();
    expect(screen.getByText('December').closest('[aria-current]')).toHaveAttribute('aria-current', 'page');
    const more = screen.getByRole('button', { name: 'Show hidden levels' });
    expect(more).toHaveAttribute('aria-haspopup', 'menu');
  });

  it('shows every item when they fit, and buttons for onSelect items', () => {
    const onSelect = vi.fn();
    render(<Breadcrumb items={[{ label: 'Contacts', onSelect }, { label: 'Malabar Estates' }]} />);
    screen.getByRole('button', { name: 'Contacts' }).click();
    expect(onSelect).toHaveBeenCalledOnce();
    expect(screen.queryByRole('button', { name: 'Show hidden levels' })).toBeNull();
  });
});
