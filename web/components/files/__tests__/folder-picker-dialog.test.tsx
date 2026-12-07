import { render, screen, fireEvent, within } from '@testing-library/react';
import { describe, it, expect, vi } from 'vitest';
import { FolderPickerDialog, type PickerFolder } from '../folder-picker-dialog';

vi.mock('next-intl', () => ({ useTranslations: () => (key: string) => key }));

const folders: PickerFolder[] = [
  { id: 'f-docs', name: 'Documents', parentId: null },
  { id: 'f-inv', name: 'Invoices', parentId: 'f-docs' },
  { id: 'f-pics', name: 'Pictures', parentId: null },
];

const open = (props: Partial<React.ComponentProps<typeof FolderPickerDialog>> = {}) => {
  const onPick = vi.fn();
  const onClose = vi.fn();
  render(
    <FolderPickerDialog isOpen onClose={onClose} onPick={onPick} title="move_to_title" confirmText="move_here" folders={folders} {...props} />,
  );
  return { onPick, onClose, tree: screen.getByRole('tree', { name: 'folders' }) };
};

describe('FolderPickerDialog', () => {
  it('shows My files with its folders, the current folder unpickable', () => {
    const { tree } = open({ currentId: 'f-pics' });
    expect(within(tree).getAllByRole('treeitem').map((i) => i.textContent)).toEqual(['my_files', 'Documents', 'Pictures']);
    expect(screen.getByRole('treeitem', { name: 'Pictures' })).toHaveAttribute('aria-disabled', 'true');
    expect(screen.getByRole('treeitem', { name: 'Pictures' })).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByRole('button', { name: 'move_here' })).toBeDisabled();
  });

  it('selects with the arrow keys, opens a folder with the right arrow, and picks on Enter', () => {
    const { onPick, onClose } = open();
    const root = screen.getByRole('treeitem', { name: 'my_files' });
    root.focus();
    fireEvent.keyDown(root, { key: 'ArrowDown' });
    const docs = screen.getByRole('treeitem', { name: 'Documents' });
    expect(docs).toHaveFocus();
    expect(docs).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByRole('button', { name: 'move_here' })).toBeEnabled();
    fireEvent.keyDown(docs, { key: 'ArrowRight' });
    expect(docs).toHaveAttribute('aria-expanded', 'true');
    fireEvent.keyDown(docs, { key: 'ArrowDown' });
    const inv = screen.getByRole('treeitem', { name: 'Invoices' });
    expect(inv).toHaveAttribute('aria-level', '3');
    fireEvent.keyDown(inv, { key: 'Enter' });
    expect(onPick).toHaveBeenCalledWith('f-inv');
    expect(onClose).toHaveBeenCalled();
  });

  it('picks My files as null on a double click, unless the items are already there', () => {
    const { onPick } = open({ currentId: 'f-pics' });
    fireEvent.doubleClick(screen.getByText('my_files'));
    expect(onPick).toHaveBeenCalledWith(null);
    fireEvent.doubleClick(screen.getByText('Pictures'));
    expect(onPick).toHaveBeenCalledTimes(1);
  });

  it('picks a clicked folder with the confirm button', () => {
    const { onPick } = open();
    fireEvent.click(screen.getByRole('treeitem', { name: 'Pictures' }));
    fireEvent.click(screen.getByRole('button', { name: 'move_here' }));
    expect(onPick).toHaveBeenCalledWith('f-pics');
  });

  it('makes a new folder in the selected one and selects it', async () => {
    const onCreateFolder = vi.fn(async (parentId: string | null, name: string) => ({ id: 'f-new', name, parentId }));
    const { onPick } = open({ onCreateFolder, newFolderName: 'New folder', initialSelectedId: 'f-docs' });
    fireEvent.click(screen.getByTestId('folder-picker-new'));
    const name = screen.getByRole('textbox', { name: 'new_folder' });
    expect(name).toHaveValue('New folder');
    fireEvent.change(name, { target: { value: 'Receipts' } });
    fireEvent.keyDown(name, { key: 'Enter' });
    expect(onCreateFolder).toHaveBeenCalledWith('f-docs', 'Receipts');
    await vi.waitFor(() => expect(screen.queryByRole('textbox', { name: 'new_folder' })).toBeNull());
    expect(onPick).not.toHaveBeenCalled();
  });

  it('says so when the new folder could not be made', async () => {
    open({ onCreateFolder: vi.fn(async () => null), newFolderName: 'New folder' });
    fireEvent.click(screen.getByTestId('folder-picker-new'));
    fireEvent.keyDown(screen.getByRole('textbox', { name: 'new_folder' }), { key: 'Enter' });
    expect(await screen.findByRole('alert')).toHaveTextContent('create_folder_error');
  });
});
