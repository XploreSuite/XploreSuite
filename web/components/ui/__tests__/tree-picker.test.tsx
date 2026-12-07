import { render, screen, fireEvent, within } from '@testing-library/react';
import { describe, it, expect, vi } from 'vitest';
import { Tree, type TreeNode } from '../tree';

const FOLDERS: TreeNode[] = [
  { id: 'root', label: 'My files', children: [{ id: 'docs', label: 'Documents' }, { id: 'pics', label: 'Pictures', disabled: true }] },
];

describe('Tree as a picker (selectionFollowsFocus, onActivate)', () => {
  it('selects as the keys move, and Enter or a double click activates; a disabled item is passed over for both', () => {
    const onSelect = vi.fn();
    const onActivate = vi.fn();
    render(
      <Tree label="Folders" items={FOLDERS} defaultExpanded={['root']} selectedId="root" onSelect={onSelect} selectionFollowsFocus onActivate={onActivate} />,
    );
    const tree = screen.getByRole('tree', { name: 'Folders' });
    const [root, docs, pics] = within(tree).getAllByRole('treeitem');
    root.focus();
    fireEvent.keyDown(root, { key: 'ArrowDown' });
    expect(docs).toHaveFocus();
    expect(onSelect).toHaveBeenLastCalledWith('docs', expect.objectContaining({ id: 'docs' }));
    fireEvent.keyDown(docs, { key: 'Enter' });
    expect(onActivate).toHaveBeenLastCalledWith('docs', expect.objectContaining({ id: 'docs' }));

    onSelect.mockClear();
    fireEvent.keyDown(docs, { key: 'ArrowDown' });
    expect(pics).toHaveFocus();
    expect(onSelect).not.toHaveBeenCalled();
    fireEvent.keyDown(pics, { key: 'Enter' });
    fireEvent.doubleClick(pics);
    expect(onActivate).toHaveBeenCalledTimes(1);

    fireEvent.doubleClick(screen.getByText('Documents'));
    expect(onActivate).toHaveBeenCalledTimes(2);
  });

  it('without selectionFollowsFocus the keys only move, and a click on the item itself selects', () => {
    const onSelect = vi.fn();
    render(<Tree label="Folders" items={FOLDERS} defaultExpanded={['root']} onSelect={onSelect} />);
    const [root, docs] = screen.getAllByRole('treeitem');
    root.focus();
    fireEvent.keyDown(root, { key: 'ArrowDown' });
    expect(docs).toHaveFocus();
    expect(onSelect).not.toHaveBeenCalled();
    fireEvent.click(docs);
    expect(onSelect).toHaveBeenCalledWith('docs', expect.anything());
  });
});
