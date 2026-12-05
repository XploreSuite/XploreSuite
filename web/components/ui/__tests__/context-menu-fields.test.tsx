import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ContextMenu, ContextMenuItem, ContextMenuItems, ContextMenuSubMenu } from '../context-menu';
import { SearchField } from '../search-field';
import { useContextMenu } from '@/hooks/use-context-menu';

// A menu that holds a field (a tag picker's filter): a menu may own only its items (axe
// aria-required-children), so the panel becomes a group named like the menu, the rows go in an
// inner role="menu" (ContextMenuItems), and the keys still work as in any menu.

afterEach(() => {
  vi.restoreAllMocks();
});

function Menu({ withField = true, withSub = false, onPick = () => {} }: { withField?: boolean; withSub?: boolean; onPick?: (what: string) => void }) {
  const { contextMenu, openContextMenu, closeContextMenu, menuRef } = useContextMenu<string>();
  const pick = (what: string) => { closeContextMenu(); onPick(what); };
  const rows = (
    <>
      <ContextMenuItem label="Urgent" onClick={() => pick('urgent')} />
      <ContextMenuItem label="Invoices" onClick={() => pick('invoices')} />
      {withSub && (
        <ContextMenuSubMenu label="More tags" testId="more">
          <ContextMenuItem label="Archive me" onClick={() => pick('archive')} />
        </ContextMenuSubMenu>
      )}
    </>
  );
  return (
    <>
      <button type="button" onClick={(e) => openContextMenu(e, 'row')}>Tags</button>
      <ContextMenu ref={menuRef} isOpen={contextMenu.isOpen} position={contextMenu.position} onClose={closeContextMenu} label="Tag">
        {withField ? (
          <>
            <SearchField size="sm" value="" onValueChange={() => {}} aria-label="Filter tags" />
            <ContextMenuItems label="Tag">{rows}</ContextMenuItems>
          </>
        ) : rows}
      </ContextMenu>
    </>
  );
}

// The field is the level's first stop (fields are stops of a menu, as before); a menu without one
// starts on its first row.
async function open(props: Parameters<typeof Menu>[0] = {}) {
  render(<Menu {...props} />);
  const trigger = screen.getByText('Tags');
  trigger.focus();
  fireEvent.click(trigger, { detail: 0 });
  const first = props.withField === false ? () => item('Urgent') : () => screen.getByRole('searchbox', { name: 'Filter tags' });
  await waitFor(() => expect(document.activeElement).toBe(first()));
  return trigger;
}

function key(k: string) {
  fireEvent.keyDown(document.activeElement ?? document.body, { key: k });
}

const item = (label: string) => screen.getByText(label).closest('[role="menuitem"]') as HTMLElement;

describe('ContextMenu holding a field', () => {
  it('is a group named like the menu around an inner menu of the rows; the field is outside it', async () => {
    await open();
    const group = screen.getByRole('group', { name: 'Tag' });
    expect(group).not.toHaveAttribute('aria-orientation');
    const menu = screen.getByRole('menu', { name: 'Tag' });
    expect(group.contains(menu)).toBe(true);
    expect(menu.contains(item('Urgent'))).toBe(true);
    const field = screen.getByRole('searchbox', { name: 'Filter tags' });
    expect(menu.contains(field)).toBe(false);
    expect(screen.getAllByRole('menu')).toHaveLength(1);
  });

  it('stays a plain menu without ContextMenuItems', async () => {
    await open({ withField: false });
    expect(screen.queryByRole('group')).toBeNull();
    const menu = screen.getByRole('menu', { name: 'Tag' });
    expect(menu).toHaveAttribute('aria-orientation', 'vertical');
    expect(menu.contains(item('Urgent'))).toBe(true);
  });

  it('moves from the field to the rows with the arrows, and through the rows', async () => {
    await open();
    const field = screen.getByRole('searchbox', { name: 'Filter tags' });
    expect(document.activeElement).toBe(field);
    key('ArrowDown');
    expect(document.activeElement).toBe(item('Urgent'));
    key('ArrowDown');
    expect(document.activeElement).toBe(item('Invoices'));
    key('ArrowUp');
    key('ArrowUp');
    expect(document.activeElement).toBe(field);
    key('ArrowUp');
    expect(document.activeElement).toBe(item('Invoices'));
  });

  it('closes the whole menu on Escape in the rows and gives the focus back', async () => {
    const trigger = await open();
    key('ArrowDown');
    key('ArrowDown');
    expect(document.activeElement).toBe(item('Invoices'));
    key('Escape');
    expect(screen.queryByRole('menu')).toBeNull();
    expect(screen.queryByRole('group')).toBeNull();
    expect(document.activeElement).toBe(trigger);
  });

  it('opens and closes a submenu among the rows', async () => {
    const onPick = vi.fn();
    await open({ withSub: true, onPick });
    // From the field (which keeps Home and End for its text), ↑ goes round to the last row.
    key('ArrowUp');
    const more = screen.getByTestId('more');
    expect(document.activeElement).toBe(more);
    key('ArrowRight');
    await waitFor(() => expect(document.activeElement).toBe(item('Archive me')));
    key('Escape');
    expect(screen.queryByText('Archive me')).toBeNull();
    expect(screen.getByRole('group', { name: 'Tag' })).toBeInTheDocument();
    expect(document.activeElement).toBe(more);
    key('ArrowRight');
    await waitFor(() => expect(document.activeElement).toBe(item('Archive me')));
    fireEvent.click(document.activeElement!);
    expect(onPick).toHaveBeenCalledWith('archive');
  });

  it('turns a submenu that holds a field into a group too', async () => {
    function Sub() {
      const { contextMenu, openContextMenu, closeContextMenu, menuRef } = useContextMenu<string>();
      return (
        <>
          <button type="button" onClick={(e) => openContextMenu(e, 'row')}>Open</button>
          <ContextMenu ref={menuRef} isOpen={contextMenu.isOpen} position={contextMenu.position} onClose={closeContextMenu} label="Message">
            <ContextMenuItem label="Reply" onClick={() => {}} />
            <ContextMenuSubMenu label="Tag" testId="tag-sub">
              <SearchField size="sm" value="" onValueChange={() => {}} aria-label="Filter tags" />
              <ContextMenuItems label="Tag">
                <ContextMenuItem label="Urgent" onClick={() => {}} />
              </ContextMenuItems>
            </ContextMenuSubMenu>
          </ContextMenu>
        </>
      );
    }
    render(<Sub />);
    const trigger = screen.getByText('Open');
    trigger.focus();
    fireEvent.click(trigger, { detail: 0 });
    await waitFor(() => expect(document.activeElement).toBe(item('Reply')));
    expect(screen.getByRole('menu', { name: 'Message' })).toBeInTheDocument();
    key('ArrowDown');
    key('ArrowRight');
    const field = () => screen.getByRole('searchbox', { name: 'Filter tags' });
    await waitFor(() => expect(document.activeElement).toBe(field()));
    expect(screen.getByRole('group', { name: 'Tag' }).contains(field())).toBe(true);
    key('ArrowDown');
    expect(document.activeElement).toBe(item('Urgent'));
    key('Escape');
    expect(screen.queryByText('Urgent')).toBeNull();
    expect(document.activeElement).toBe(screen.getByTestId('tag-sub'));
  });
});

describe('ContextMenuItems in a menu that is not a ContextMenu', () => {
  it('is an unnamed group of that menu, not a second menu of the same name (the phone More panel)', () => {
    render(
      <div role="menu" aria-label="Tag">
        <ContextMenuItems label="Tag">
          <button type="button" role="menuitem">Work</button>
        </ContextMenuItems>
      </div>,
    );
    expect(screen.getAllByRole('menu')).toHaveLength(1);
    const group = screen.getByRole('group');
    expect(group).not.toHaveAttribute('aria-label');
    expect(screen.getByRole('menu', { name: 'Tag' })).toContainElement(screen.getByRole('menuitem', { name: 'Work' }));
  });

  it('is the menu in a sheet that is not a menu', () => {
    render(
      <div>
        <ContextMenuItems label="Tag">
          <button type="button" role="menuitem">Work</button>
        </ContextMenuItems>
      </div>,
    );
    expect(screen.getByRole('menu', { name: 'Tag' })).toContainElement(screen.getByRole('menuitem', { name: 'Work' }));
  });
});
