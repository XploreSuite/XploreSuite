import * as React from 'react';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { describe, it, expect, vi } from 'vitest';
import { SidebarNav, SidebarNavHeader, SidebarNavLabel, SidebarNavRow, SidebarNavButton } from '../sidebar-nav';
import { ListRow } from '../list-row';

describe('SidebarNavLabel', () => {
  it('names a sub-list in the sub-section look, with an icon, and is not a control', () => {
    const ref = React.createRef<HTMLDivElement>();
    render(
      <SidebarNav label="Contacts">
        <SidebarNavHeader label="Work account" expanded onToggle={() => {}} />
        <SidebarNavLabel ref={ref} data-testid="sub" icon={<svg data-testid="icon" />}>Shared by Asha</SidebarNavLabel>
        <SidebarNavRow>
          <SidebarNavButton>Family</SidebarNavButton>
        </SidebarNavRow>
      </SidebarNav>,
    );
    const sub = screen.getByTestId('sub');
    expect(ref.current).toBe(sub);
    expect(sub).toHaveClass('xs-sidenav-hdrow');
    expect(sub).toHaveAttribute('data-sub', '');
    expect(sub.querySelector('.xs-sidenav-hd .xs-sidenav-hd-lbl')).toHaveTextContent('Shared by Asha');
    expect(within(sub).getByTestId('icon')).toBeInTheDocument();
    expect(within(sub).queryByRole('button')).toBeNull();
    // The folding header next to it stays a button with aria-expanded.
    expect(screen.getByRole('button', { name: 'Work account' })).toHaveAttribute('aria-expanded', 'true');
  });
});

describe('ListRow rowRole="listitem"', () => {
  it('is a list item that holds its own controls; a click on the row selects, the control does not', () => {
    const onSelect = vi.fn();
    const onTick = vi.fn();
    render(
      <div role="list" aria-label="Directory">
        <ListRow rowRole="listitem" layout="free" onSelect={onSelect} data-selected="" checked>
          <button type="button" role="checkbox" aria-checked onClick={(e) => { e.stopPropagation(); onTick(); }} aria-label="Select Asha" />
          <span>Asha Menon</span>
        </ListRow>
      </div>,
    );
    const item = within(screen.getByRole('list', { name: 'Directory' })).getByRole('listitem');
    expect(item.tagName).toBe('DIV');
    expect(item).toHaveClass('xs-row');
    expect(item).toHaveAttribute('data-selected', '');
    expect(item).toHaveAttribute('data-checked', '');
    fireEvent.click(screen.getByRole('checkbox', { name: 'Select Asha' }));
    expect(onTick).toHaveBeenCalledTimes(1);
    expect(onSelect).not.toHaveBeenCalled();
    fireEvent.click(screen.getByText('Asha Menon'));
    expect(onSelect).toHaveBeenCalledTimes(1);
  });

  it('ignores clicks while disabled', () => {
    const onSelect = vi.fn();
    render(<ListRow rowRole="listitem" layout="free" disabled onSelect={onSelect}>Gone</ListRow>);
    const item = screen.getByRole('listitem');
    expect(item).toHaveAttribute('aria-disabled', 'true');
    fireEvent.click(item);
    expect(onSelect).not.toHaveBeenCalled();
  });
});
