import * as React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, it, expect, vi } from 'vitest';
import { TaskCheck, TaskQuickInput, TaskRow, TaskRowMain, TaskTitle } from '../tasks';
import { SidebarNav } from '../sidebar-nav';

describe('task list parts', () => {
  it('draws a row with the library classes, selected by data-selected, its tick and open button separate', () => {
    const toggle = vi.fn();
    const open = vi.fn();
    const row = vi.fn();
    render(
      <TaskRow data-testid="row" selected onClick={row} className="flex px-4">
        <TaskCheck done={false} label="Mark complete" onClick={(e) => { e.stopPropagation(); toggle(); }} />
        <TaskRowMain onClick={(e) => { e.stopPropagation(); open(); }}>
          <TaskTitle>File the GST return</TaskTitle>
        </TaskRowMain>
      </TaskRow>,
    );
    const el = screen.getByTestId('row');
    expect(el).toHaveClass('xs-task-row', 'flex', 'px-4');
    expect(el).toHaveAttribute('data-selected', '');
    const tick = screen.getByRole('button', { name: 'Mark complete' });
    expect(tick).toHaveClass('xs-task-check');
    expect(tick).toHaveAttribute('type', 'button');
    expect(tick).not.toHaveAttribute('data-done');
    expect(tick.querySelector('svg')).toBeNull();
    fireEvent.click(tick);
    expect(toggle).toHaveBeenCalledTimes(1);
    const main = screen.getByRole('button', { name: 'File the GST return' });
    expect(main).toHaveClass('xs-task-main');
    fireEvent.click(main);
    expect(open).toHaveBeenCalledTimes(1);
    expect(row).not.toHaveBeenCalled();
  });

  it('marks a done task: the tick filled with its check, the title struck through', () => {
    render(
      <TaskRow data-testid="row">
        <TaskCheck done label="Mark incomplete" />
        <TaskTitle done>Renew the domain</TaskTitle>
      </TaskRow>,
    );
    expect(screen.getByTestId('row')).not.toHaveAttribute('data-selected');
    const tick = screen.getByRole('button', { name: 'Mark incomplete' });
    expect(tick).toHaveAttribute('data-done', '');
    expect(tick.querySelector('svg')).toHaveAttribute('aria-hidden', 'true');
    expect(screen.getByText('Renew the domain')).toHaveAttribute('data-done', '');
  });

  it('is a bare text field for the quick add, named by the caller, with its ref', () => {
    const ref = React.createRef<HTMLInputElement>();
    const change = vi.fn();
    render(<TaskQuickInput ref={ref} aria-label="Add a task" placeholder="Add a task" value="" onChange={change} />);
    const input = screen.getByRole('textbox', { name: 'Add a task' });
    expect(input).toHaveClass('xs-task-quick');
    expect(input).toHaveAttribute('type', 'text');
    expect(ref.current).toBe(input);
    fireEvent.change(input, { target: { value: 'Call Asha tomorrow' } });
    expect(change).toHaveBeenCalled();
  });
});

describe('SidebarNav countTone bad', () => {
  it('draws the count in the danger tone and keeps the name as shown', () => {
    render(
      <SidebarNav
        label="Tasks"
        current="all"
        groups={[{ id: 'g', items: [{ id: 'all', label: 'All', count: 3 }, { id: 'overdue', label: 'Overdue', count: 2, countTone: 'bad' }] }]}
      />,
    );
    const overdue = screen.getByRole('button', { name: 'Overdue, 2' });
    expect(overdue.querySelector('.xs-sidenav-count')).toHaveAttribute('data-tone', 'bad');
    expect(screen.getByRole('button', { name: 'All, 3' }).querySelector('.xs-sidenav-count')).not.toHaveAttribute('data-tone');
  });
});
