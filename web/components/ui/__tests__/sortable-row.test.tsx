// SPDX-License-Identifier: AGPL-3.0-only
import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { SortableList, SortableRow } from '../sortable-row';

describe('SortableList / SortableRow', () => {
  it('is a named list of draggable list items with a decorative grip', () => {
    render(
      <SortableList label="Rules">
        <SortableRow>One</SortableRow>
        <SortableRow grip={false} draggable={false}>Two</SortableRow>
      </SortableList>,
    );
    const list = screen.getByRole('list', { name: 'Rules' });
    const [one, two] = screen.getAllByRole('listitem');
    expect(list).toHaveClass('xs-sort-list');
    expect(one).toHaveAttribute('draggable', 'true');
    expect(one.querySelector('.xs-sort-grip')).toHaveAttribute('aria-hidden', 'true');
    expect(two).toHaveAttribute('draggable', 'false');
    expect(two.querySelector('.xs-sort-grip')).toBeNull();
  });

  it('says its state as data: dragging, drop target, dimmed, pointer-only grip', () => {
    render(<SortableRow dragging dropTarget dimmed grip="pointer">Row</SortableRow>);
    const row = screen.getByRole('listitem');
    expect(row).toHaveAttribute('data-dragging');
    expect(row).toHaveAttribute('data-drop');
    expect(row).toHaveAttribute('data-dim');
    expect(row.querySelector('.xs-sort-grip')).toHaveAttribute('data-pointer-only');
    expect(row.className).toBe('xs-sort-row');
  });

  it('bare and selected: a tree row outside a SortableList, no frame, the selection tint', () => {
    render(<SortableRow bare selected grip={false} draggable={false} listItem={false}>Folder</SortableRow>);
    const row = screen.getByText('Folder');
    expect(row).not.toHaveAttribute('role');
    expect(row).toHaveAttribute('data-bare');
    expect(row).toHaveAttribute('data-selected');
  });

  it('passes the drag events through', () => {
    const onDragStart = vi.fn();
    const onDrop = vi.fn();
    render(<SortableRow onDragStart={onDragStart} onDrop={onDrop}>Row</SortableRow>);
    fireEvent.dragStart(screen.getByRole('listitem'));
    fireEvent.drop(screen.getByRole('listitem'));
    expect(onDragStart).toHaveBeenCalledOnce();
    expect(onDrop).toHaveBeenCalledOnce();
  });
});
