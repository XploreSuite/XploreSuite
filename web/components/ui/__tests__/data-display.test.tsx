// SPDX-License-Identifier: AGPL-3.0-only
import * as React from 'react';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { ListHeader, ListRow, ListRows } from '../list-row';
import { Table, type TableColumn } from '../table';
import { Count, StatusPill, Tag } from '../status-pill';
import { Badge } from '../badge';
import { Chip } from '../chip';
import { Skeleton, SkeletonRows, SkeletonText } from '../skeleton';
import { CircularProgress, Progress } from '../progress';
import { KeyValueList } from '../key-value';
import { Tree, type TreeNode } from '../tree';
import { Card, CardLink } from '../card';
import { Sparkline, StatCard } from '../stat-card';
import { AvatarFace } from '../avatar';
import { Separator } from '../separator';

describe('ListHeader', () => {
  it('names the list with a heading, reads the count and offers the filter', () => {
    const onFilter = vi.fn();
    render(<ListHeader title="Inbox" count={12} countLabel="12 unread" onFilter={onFilter} filterActive />);
    expect(screen.getByRole('heading', { level: 2, name: 'Inbox' })).toHaveClass('xs-list-hd-title');
    expect(screen.getByText('12 unread')).toHaveClass('xs-sr');
    const filter = screen.getByRole('button', { name: 'Filter' });
    expect(filter).toHaveAttribute('aria-pressed', 'true');
    fireEvent.click(filter);
    expect(onFilter).toHaveBeenCalledOnce();
  });
});

describe('ListRow', () => {
  const rows = (mode: 'buttons' | 'listbox' | 'links', onSelect = vi.fn()) =>
    render(
      <ListRows mode={mode} label="Messages">
        <ListRow from="Rajesh Pillai" subject="Quote" snippet="Rates" time="10:42" selected onSelect={() => onSelect('a')} href={mode === 'links' ? '/a' : undefined} />
        <ListRow from="Anil Kumar" subject="Invoice" time="09:15" unread onSelect={() => onSelect('b')} href={mode === 'links' ? '/b' : undefined} />
        <ListRow from="Archived" subject="Old" disabled onSelect={() => onSelect('c')} href={mode === 'links' ? '/c' : undefined} />
        <ListRow from="Priya Menon" subject="Lunch" onSelect={() => onSelect('d')} href={mode === 'links' ? '/d' : undefined} />
      </ListRows>,
    );

  it('as buttons: aria-current on the selected row, unread read out and drawn bold', () => {
    rows('buttons');
    const btns = screen.getAllByRole('button');
    expect(btns[0]).toHaveAttribute('aria-current', 'true');
    expect(btns[1]).not.toHaveAttribute('aria-current');
    expect(btns[1]).toHaveAttribute('data-unread');
    expect(btns[1]).toHaveAccessibleName(/Anil Kumar\s*\(unread\)/);
    expect(btns[0]).toHaveClass('xs-row');
  });

  it('is one Tab stop (the selected row) and arrows skip disabled rows', () => {
    rows('buttons');
    const btns = screen.getAllByRole('button');
    expect(btns.map((b) => b.tabIndex)).toEqual([0, -1, -1, -1]);
    btns[0].focus();
    fireEvent.keyDown(btns[0], { key: 'ArrowDown' });
    expect(btns[1]).toHaveFocus();
    fireEvent.keyDown(btns[1], { key: 'ArrowDown' });
    expect(btns[3]).toHaveFocus();
    fireEvent.keyDown(btns[3], { key: 'Home' });
    expect(btns[0]).toHaveFocus();
    fireEvent.keyDown(btns[0], { key: 'End' });
    expect(btns[3]).toHaveFocus();
    expect(btns[3].tabIndex).toBe(0);
  });

  it('as a listbox: options with aria-selected; Enter and Space select; disabled does nothing', () => {
    const onSelect = vi.fn();
    rows('listbox', onSelect);
    const box = screen.getByRole('listbox', { name: 'Messages' });
    const opts = within(box).getAllByRole('option');
    expect(opts.map((o) => o.getAttribute('aria-selected'))).toEqual(['true', 'false', 'false', 'false']);
    opts[1].focus();
    fireEvent.keyDown(opts[1], { key: 'Enter' });
    expect(onSelect).toHaveBeenLastCalledWith('b');
    fireEvent.keyDown(opts[1], { key: ' ' });
    expect(onSelect).toHaveBeenCalledTimes(2);
    fireEvent.click(opts[2]);
    expect(onSelect).toHaveBeenCalledTimes(2);
    expect(opts[2]).toHaveAttribute('aria-disabled', 'true');
  });

  it('as links: aria-current="page"', () => {
    rows('links');
    const links = screen.getAllByRole('link');
    expect(links[0]).toHaveAttribute('aria-current', 'page');
    expect(links[0]).toHaveAttribute('href', '/a');
  });
});

interface Line { item: string; amount: number }
const LINES: Line[] = [
  { item: 'Cloves', amount: 56000 },
  { item: 'Green cardamom', amount: 1090000 },
  { item: 'Black pepper', amount: 128000 },
];
const COLS: TableColumn<Line>[] = [
  { key: 'item', header: 'Item', sortable: true },
  { key: 'amount', header: 'Amount (₹)', numeric: true, sortable: true, cell: (r) => r.amount.toLocaleString('en-IN') },
];

describe('Table', () => {
  it('sorts with a keyboard-operable header button and reports aria-sort', () => {
    render(<Table caption="Quote" columns={COLS} rows={LINES} rowKey={(r) => r.item} />);
    expect(screen.getByRole('table', { name: 'Quote' })).toBeInTheDocument();
    const amount = screen.getByRole('columnheader', { name: /Amount/ });
    expect(amount).toHaveAttribute('aria-sort', 'none');
    expect(amount).toHaveAttribute('data-numeric');
    fireEvent.click(within(amount).getByRole('button'));
    expect(amount).toHaveAttribute('aria-sort', 'ascending');
    expect(screen.getAllByRole('row').slice(1).map((r) => r.textContent)).toEqual(['Cloves56,000', 'Black pepper1,28,000', 'Green cardamom10,90,000']);
    fireEvent.click(within(amount).getByRole('button'));
    expect(amount).toHaveAttribute('aria-sort', 'descending');
    expect(screen.getAllByRole('row')[1].textContent).toBe('Green cardamom10,90,000');
  });

  it('selects rows with checkboxes, select-all goes mixed then all', () => {
    const onSel = vi.fn();
    render(<Table caption="Quote" columns={COLS} rows={LINES} rowKey={(r) => r.item} selectable selectRowLabel={(r) => `Select ${r.item}`} onSelectedChange={onSel} />);
    fireEvent.click(screen.getByRole('checkbox', { name: 'Select Cloves' }));
    expect(onSel).toHaveBeenLastCalledWith(['Cloves']);
    const row = screen.getByRole('checkbox', { name: 'Select Cloves' }).closest('tr')!;
    expect(row).toHaveAttribute('aria-selected', 'true');
    const all = screen.getByRole('checkbox', { name: 'Select all rows' });
    expect(all).toHaveAttribute('aria-checked', 'mixed');
    fireEvent.click(all);
    expect(onSel).toHaveBeenLastCalledWith(['Cloves', 'Green cardamom', 'Black pepper']);
    fireEvent.click(all);
    expect(onSel).toHaveBeenLastCalledWith([]);
  });

  it('opens a row with click or Enter, not from its checkbox', () => {
    const open = vi.fn();
    render(<Table caption="Quote" columns={COLS} rows={LINES} rowKey={(r) => r.item} selectable onRowClick={open} />);
    const row = screen.getAllByRole('row')[1];
    fireEvent.click(within(row).getByRole('checkbox'));
    expect(open).not.toHaveBeenCalled();
    fireEvent.click(within(row).getAllByRole('cell')[1]);
    expect(open).toHaveBeenCalledWith(LINES[0]);
    fireEvent.keyDown(row, { key: 'Enter' });
    expect(open).toHaveBeenCalledTimes(2);
  });

  it('shows loading rows (aria-busy) and an empty row', () => {
    const { rerender } = render(<Table caption="Quote" columns={COLS} rows={[]} rowKey={(r) => r.item} loading />);
    expect(screen.getByRole('table')).toHaveAttribute('aria-busy', 'true');
    rerender(<Table caption="Quote" columns={COLS} rows={[]} rowKey={(r) => r.item} empty="No invoices yet." />);
    expect(screen.getByRole('cell', { name: 'No invoices yet.' })).toHaveAttribute('colspan', '2');
  });

  it('a scrolling frame is a named, focusable region', () => {
    render(<Table caption="Stock" columns={COLS} rows={LINES} rowKey={(r) => r.item} maxHeight={120} stickyHeader />);
    const region = screen.getByRole('region', { name: 'Stock' });
    expect(region).toHaveAttribute('tabindex', '0');
  });
});

describe('pills, tags, counts', () => {
  it('draws a status pill with its tone and dot; the word carries the status', () => {
    render(<><StatusPill tone="bad">Short 20 kg</StatusPill><Tag>Supplier</Tag><Count value={1500} /><Badge variant="count">3</Badge></>);
    const pill = screen.getByText('Short 20 kg');
    expect(pill).toHaveClass('xs-badge');
    expect(pill).toHaveAttribute('data-tone', 'bad');
    expect(pill).toHaveAttribute('data-dot');
    expect(screen.getByText('Supplier')).toHaveClass('xs-tag');
    expect(screen.getByText('999+')).toHaveClass('xs-count');
    expect(screen.getByText('3')).toHaveAttribute('data-tone', 'count');
  });
});

describe('Chip', () => {
  it('a filter chip toggles with aria-pressed', () => {
    function F() {
      const [on, setOn] = React.useState(false);
      return <Chip selected={on} onSelectedChange={setOn}>Unread</Chip>;
    }
    render(<F />);
    const chip = screen.getByRole('button', { name: 'Unread' });
    expect(chip).toHaveAttribute('aria-pressed', 'false');
    fireEvent.click(chip);
    expect(chip).toHaveAttribute('aria-pressed', 'true');
  });

  it('a removable chip has a named remove button, also on Backspace / Delete', () => {
    const onRemove = vi.fn();
    render(<Chip onRemove={onRemove}>Priya Menon</Chip>);
    const x = screen.getByRole('button', { name: 'Remove Priya Menon' });
    fireEvent.click(x);
    fireEvent.keyDown(x, { key: 'Backspace' });
    fireEvent.keyDown(x, { key: 'Delete' });
    expect(onRemove).toHaveBeenCalledTimes(3);
  });

  it('a disabled filter chip does not toggle', () => {
    const on = vi.fn();
    render(<Chip selected={false} onSelectedChange={on} disabled>Flagged</Chip>);
    fireEvent.click(screen.getByRole('button', { name: 'Flagged' }));
    expect(on).not.toHaveBeenCalled();
  });
});

describe('Skeleton, Progress', () => {
  it('skeleton shapes are hidden; a labelled group is a status', () => {
    const { container } = render(<><Skeleton shape="title" /><SkeletonText label="Loading message" /><SkeletonRows rows={2} /></>);
    expect(container.querySelector('[data-shape="title"]')).toHaveAttribute('aria-hidden', 'true');
    expect(screen.getByRole('status', { name: 'Loading message' })).toHaveClass('xs-skel');
    expect(container.querySelectorAll('[data-layout="row"]')).toHaveLength(2);
  });

  it('determinate progress reports its value; indeterminate has none', () => {
    const { rerender } = render(<Progress label="Uploading" value={62} />);
    const bar = screen.getByRole('progressbar', { name: 'Uploading' });
    expect(bar).toHaveAttribute('aria-valuenow', '62');
    expect(bar).toHaveAttribute('aria-valuetext', '62%');
    expect(bar.style.getPropertyValue('--xs-progress')).toBe('62%');
    rerender(<Progress label="Uploading" indeterminate />);
    expect(screen.getByRole('progressbar')).not.toHaveAttribute('aria-valuenow');
    expect(screen.getByRole('progressbar')).toHaveAttribute('data-indeterminate');
  });

  it('labelled progress shows the label and value text', () => {
    render(<Progress label="Storage used" showLabel value={9.1} max={10} valueText="9.1 of 10 GB" />);
    expect(screen.getByRole('progressbar', { name: 'Storage used' })).toHaveAttribute('aria-valuetext', '9.1 of 10 GB');
    expect(screen.getByText('9.1 of 10 GB')).toBeInTheDocument();
  });

  it('circular progress is a named progressbar', () => {
    render(<CircularProgress label="Quota" value={72} showValue />);
    expect(screen.getByRole('progressbar', { name: 'Quota' })).toHaveAttribute('aria-valuenow', '72');
    expect(screen.getByText('72%')).toBeInTheDocument();
  });
});

describe('KeyValueList', () => {
  it('is a description list', () => {
    const { container } = render(<KeyValueList items={[{ label: 'Amount', value: '₹1,42,380', numeric: true }]} />);
    expect(container.querySelector('dl dt')!.textContent).toBe('Amount');
    expect(container.querySelector('dl dd')).toHaveAttribute('data-numeric');
  });
});

const FOLDERS: TreeNode[] = [
  { id: 'inbox', label: 'Inbox', count: 12, countLabel: 'unread' },
  { id: 'suppliers', label: 'Suppliers', children: [{ id: 'malabar', label: 'Malabar Estates' }, { id: 'idukki', label: 'Idukki Growers' }] },
  { id: 'sent', label: 'Sent' },
];

describe('Tree', () => {
  it('has tree semantics, one Tab stop and arrow keys that open, close and move', () => {
    const onSelect = vi.fn();
    render(<Tree label="Folders" items={FOLDERS} selectedId="inbox" onSelect={onSelect} />);
    const tree = screen.getByRole('tree', { name: 'Folders' });
    const items = () => within(tree).getAllByRole('treeitem');
    expect(items()).toHaveLength(3);
    expect(items()[0]).toHaveAttribute('aria-selected', 'true');
    expect(items()[0]).toHaveAccessibleName(/Inbox/);
    expect(items().map((i) => i.tabIndex)).toEqual([0, -1, -1]);
    const sup = items()[1];
    expect(sup).toHaveAttribute('aria-expanded', 'false');
    items()[0].focus();
    fireEvent.keyDown(items()[0], { key: 'ArrowDown' });
    expect(sup).toHaveFocus();
    fireEvent.keyDown(sup, { key: 'ArrowRight' });
    expect(sup).toHaveAttribute('aria-expanded', 'true');
    // the children show as the next items, one level down, not inside the open folder (flat rows:
    // the folder's text stays its own, WCAG 2.5.3)
    expect(items().map((i) => i.getAttribute('aria-level'))).toEqual(['1', '1', '2', '2', '1']);
    expect(items()[2]).toHaveAccessibleName('Malabar Estates');
    expect(items()[3]).toHaveAttribute('aria-posinset', '2');
    expect(items()[3]).toHaveAttribute('aria-setsize', '2');
    expect(items()[4]).toHaveAttribute('aria-posinset', '3');
    expect(sup.textContent).toBe('Suppliers');
    expect(within(sup).queryByRole('treeitem')).toBeNull();
    fireEvent.keyDown(sup, { key: 'ArrowRight' });
    const malabar = screen.getByRole('treeitem', { name: /Malabar/ });
    expect(malabar).toHaveFocus();
    expect(malabar).toHaveAttribute('aria-level', '2');
    fireEvent.keyDown(malabar, { key: 'Enter' });
    expect(onSelect).toHaveBeenLastCalledWith('malabar', expect.objectContaining({ id: 'malabar' }));
    fireEvent.keyDown(malabar, { key: 'ArrowLeft' });
    expect(sup).toHaveFocus();
    fireEvent.keyDown(sup, { key: 'ArrowLeft' });
    expect(sup).toHaveAttribute('aria-expanded', 'false');
    fireEvent.keyDown(sup, { key: 'End' });
    expect(screen.getByRole('treeitem', { name: 'Sent' })).toHaveFocus();
    fireEvent.keyDown(screen.getByRole('treeitem', { name: 'Sent' }), { key: 'i' });
    expect(screen.getByRole('treeitem', { name: /Inbox/ })).toHaveFocus();
  });

  it('reads label and count as two words in the name and on screen', () => {
    render(<Tree label="Folders" items={FOLDERS} />);
    const inbox = screen.getByRole('treeitem', { name: 'Inbox 12 unread' });
    expect(inbox.querySelector('.xs-tree-row')!.textContent).toBe('Inbox 12 unread');
  });

  it('clicking a row selects it; the twisty toggles without selecting', () => {
    const onSelect = vi.fn();
    const { container } = render(<Tree label="Folders" items={FOLDERS} onSelect={onSelect} />);
    fireEvent.click(screen.getByText('Sent'));
    expect(onSelect).toHaveBeenCalledWith('sent', expect.anything());
    fireEvent.click(container.querySelectorAll('.xs-tree-twisty')[1]);
    expect(screen.getByRole('treeitem', { name: /Suppliers/ })).toHaveAttribute('aria-expanded', 'true');
    expect(onSelect).toHaveBeenCalledTimes(1);
  });
});

describe('Card, StatCard, Avatar face, Separator', () => {
  it('an interactive card carries its state as data attributes', () => {
    render(<Card interactive selected><CardLink href="#x">Tracker</CardLink></Card>);
    const card = screen.getByRole('link', { name: 'Tracker' }).closest('[data-slot="card"]')!;
    expect(card).toHaveClass('xs-card');
    expect(card).toHaveAttribute('data-interactive');
    expect(card).toHaveAttribute('data-selected');
  });

  it('a stat card says its change in words, with the tone from upIsGood', () => {
    const { container } = render(
      <StatCard label="Overdue invoices" value="7" delta={{ value: '+2', direction: 'up', upIsGood: false, label: 'up 2 since Monday' }} sparkline={<Sparkline values={[1, 2, 3]} />} />,
    );
    expect(screen.getByText('up 2 since Monday')).toHaveClass('xs-sr');
    expect(container.querySelector('.xs-stat-delta')).toHaveAttribute('data-tone', 'bad');
    expect(container.querySelector('svg.xs-spark')).toHaveAttribute('aria-hidden', 'true');
  });

  it('a sparkline with fewer than two values draws nothing', () => {
    const { container } = render(<Sparkline values={[3]} />);
    expect(container.firstChild).toBeNull();
  });

  it('the avatar face uses the theme colours by default and a person colour on request', () => {
    const { container, rerender } = render(<AvatarFace initials="AN" size="top" />);
    const el = container.firstElementChild as HTMLElement;
    expect(el).toHaveAttribute('data-tone', 'theme');
    expect(el).toHaveAttribute('data-size', 'top');
    expect(el.style.backgroundColor).toBe('');
    rerender(<AvatarFace initials="AN" tone="person" color="#0d9488" />);
    expect((container.firstElementChild as HTMLElement).style.backgroundColor).toBe('rgb(13, 148, 136)');
  });

  it('a separator draws its orientation', () => {
    const { container } = render(<Separator orientation="vertical" decorative={false} />);
    const sep = container.firstElementChild!;
    expect(sep).toHaveClass('xs-sep');
    expect(sep).toHaveAttribute('aria-orientation', 'vertical');
  });
});
