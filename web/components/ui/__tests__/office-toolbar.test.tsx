import * as React from 'react';
import { render, screen, fireEvent, act, within } from '@testing-library/react';
import { describe, it, expect, vi } from 'vitest';
import {
  DocToolbar,
  FormulaBar,
  SheetGrid,
  SheetTabs,
  SheetTitle,
  SheetsToolbar,
  Toolbar,
  ToolbarAction,
  ToolbarGroup,
  ToolbarToggle,
  type SheetsToolbarState,
} from '../office-toolbar';

function Parts({ onBold = () => {} }: { onBold?: (v: boolean) => void }) {
  const [bold, setBold] = React.useState(false);
  return (
    <Toolbar aria-label="Formatting">
      <ToolbarGroup>
        <ToolbarAction label="Undo" icon={<svg />} />
        <ToolbarAction label="Redo" icon={<svg />} disabled />
      </ToolbarGroup>
      <ToolbarGroup>
        <ToolbarToggle
          label="Bold"
          icon={<svg />}
          shortcut="Control+B"
          pressed={bold}
          onPressedChange={(v) => {
            setBold(v);
            onBold(v);
          }}
        />
        <ToolbarToggle label="Italic" icon={<svg />} pressed={false} />
      </ToolbarGroup>
    </Toolbar>
  );
}

describe('Toolbar', () => {
  it('is a named toolbar of named groups with one tab stop', () => {
    render(<Parts />);
    const bar = screen.getByRole('toolbar', { name: 'Formatting' });
    expect(bar).toHaveClass('xs-otb');
    expect(screen.getAllByRole('group')).toHaveLength(2);
    const buttons = screen.getAllByRole('button');
    expect(buttons.filter((b) => b.tabIndex === 0)).toEqual([screen.getByRole('button', { name: 'Undo' })]);
  });

  it('moves focus with the arrow keys, skipping disabled items, wrapping, Home and End', () => {
    render(<Parts />);
    const undo = screen.getByRole('button', { name: 'Undo' });
    undo.focus();
    fireEvent.keyDown(undo, { key: 'ArrowRight' });
    const bold = screen.getByRole('button', { name: 'Bold' });
    expect(bold).toHaveFocus();
    expect(bold.tabIndex).toBe(0);
    expect(undo.tabIndex).toBe(-1);
    fireEvent.keyDown(bold, { key: 'End' });
    expect(screen.getByRole('button', { name: 'Italic' })).toHaveFocus();
    fireEvent.keyDown(screen.getByRole('button', { name: 'Italic' }), { key: 'ArrowRight' });
    expect(undo).toHaveFocus();
    fireEvent.keyDown(undo, { key: 'ArrowLeft' });
    expect(screen.getByRole('button', { name: 'Italic' })).toHaveFocus();
    fireEvent.keyDown(screen.getByRole('button', { name: 'Italic' }), { key: 'Home' });
    expect(undo).toHaveFocus();
  });

  it('toggles carry aria-pressed, a shortcut and flip on click', () => {
    const onBold = vi.fn();
    render(<Parts onBold={onBold} />);
    const bold = screen.getByRole('button', { name: 'Bold' });
    expect(bold).toHaveAttribute('aria-pressed', 'false');
    expect(bold).toHaveAttribute('aria-keyshortcuts', 'Control+B');
    expect(bold).toHaveAttribute('title', 'Bold (Control+B)');
    fireEvent.click(bold);
    expect(onBold).toHaveBeenCalledWith(true);
    expect(bold).toHaveAttribute('aria-pressed', 'true');
  });

  it('disables every item when the toolbar is disabled', () => {
    render(
      <Toolbar aria-label="Read only" disabled>
        <ToolbarGroup>
          <ToolbarAction label="Undo" icon={<svg />} />
          <ToolbarToggle label="Bold" icon={<svg />} pressed />
        </ToolbarGroup>
      </Toolbar>,
    );
    expect(screen.getByRole('toolbar')).toHaveAttribute('aria-disabled', 'true');
    expect(screen.getByRole('button', { name: 'Undo' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Bold' })).toBeDisabled();
  });
});

describe('SheetsToolbar and DocToolbar', () => {
  const state: SheetsToolbarState = { bold: true, italic: false, underline: false, font: 'Inter', size: '11', align: 'left' };

  it('SheetsToolbar: the mock\'s controls, B pressed, commands out', () => {
    const onCommand = vi.fn();
    render(<SheetsToolbar state={state} fonts={['Inter', 'Sora']} onCommand={onCommand} canRedo={false} />);
    expect(screen.getByRole('toolbar', { name: 'Formatting' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Bold' })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('button', { name: 'Italic' })).toHaveAttribute('aria-pressed', 'false');
    expect(screen.getByRole('button', { name: 'Font: Inter' })).toHaveClass('xs-dd');
    expect(screen.getByRole('button', { name: 'Font size: 11' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Redo' })).toBeDisabled();
    fireEvent.click(screen.getByRole('button', { name: 'Italic' }));
    expect(onCommand).toHaveBeenLastCalledWith({ type: 'italic', value: true });
    fireEvent.click(screen.getByRole('button', { name: 'Sum' }));
    expect(onCommand).toHaveBeenLastCalledWith({ type: 'sum' });
    fireEvent.click(screen.getByRole('button', { name: 'Rupee format' }));
    expect(onCommand).toHaveBeenLastCalledWith({ type: 'format-currency' });
  });

  it('DocToolbar: lists and alignment as toggles, a list toggles off again', () => {
    const onCommand = vi.fn();
    render(<DocToolbar state={{ bold: false, italic: false, underline: false, list: 'bullet', align: 'center', style: 'normal' }} onCommand={onCommand} />);
    expect(screen.getByRole('button', { name: 'Paragraph style: Normal text' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Bulleted list' })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('button', { name: 'Align centre' })).toHaveAttribute('aria-pressed', 'true');
    fireEvent.click(screen.getByRole('button', { name: 'Bulleted list' }));
    expect(onCommand).toHaveBeenLastCalledWith({ type: 'list', value: null });
    fireEvent.click(screen.getByRole('button', { name: 'Numbered list' }));
    expect(onCommand).toHaveBeenLastCalledWith({ type: 'list', value: 'number' });
    fireEvent.click(screen.getByRole('button', { name: 'Align right' }));
    expect(onCommand).toHaveBeenLastCalledWith({ type: 'align', value: 'right' });
    expect(screen.getByRole('button', { name: 'Insert' })).toHaveAttribute('aria-haspopup', 'menu');
  });
});

describe('FormulaBar', () => {
  it('names its fields; Enter commits, Escape cancels', () => {
    const onCommit = vi.fn();
    const onCancel = vi.fn();
    const onChange = vi.fn();
    render(<FormulaBar cellRef="D3" formula="=B3*C3" onFormulaChange={onChange} onFormulaCommit={onCommit} onFormulaCancel={onCancel} />);
    expect(screen.getByRole('group', { name: 'Formula bar' })).toHaveClass('xs-fx');
    const ref = screen.getByRole('textbox', { name: 'Cell reference' });
    expect(ref).toHaveValue('D3');
    expect(ref).toHaveAttribute('readonly');
    const f = screen.getByRole('textbox', { name: 'Formula' });
    fireEvent.change(f, { target: { value: '=B3*C3*1.05' } });
    expect(onChange).toHaveBeenCalledWith('=B3*C3*1.05');
    fireEvent.keyDown(f, { key: 'Enter' });
    expect(onCommit).toHaveBeenCalledWith('=B3*C3');
    fireEvent.keyDown(f, { key: 'Escape' });
    expect(onCancel).toHaveBeenCalled();
  });

  it('goes to a typed cell and marks a reference that is not one', () => {
    const go = vi.fn((r: string) => r !== 'XX');
    render(<FormulaBar cellRef="A1" formula="" onCellRefSubmit={go} />);
    const ref = screen.getByRole('textbox', { name: 'Cell reference' });
    fireEvent.change(ref, { target: { value: 'b7' } });
    fireEvent.keyDown(ref, { key: 'Enter' });
    expect(go).toHaveBeenLastCalledWith('B7');
    expect(ref).not.toHaveAttribute('aria-invalid');
    fireEvent.change(ref, { target: { value: 'xx' } });
    fireEvent.keyDown(ref, { key: 'Enter' });
    expect(ref).toHaveAttribute('aria-invalid', 'true');
    fireEvent.keyDown(ref, { key: 'Escape' });
    expect(ref).toHaveValue('A1');
  });

  it('reads out a formula error with the field', () => {
    render(<FormulaBar cellRef="E3" formula="=SUMM(D2:D3)" onFormulaChange={() => {}} error="Unknown function SUMM" />);
    expect(screen.getByRole('alert')).toHaveTextContent('Unknown function SUMM');
    const f = screen.getByRole('textbox', { name: 'Formula' });
    expect(f).toHaveAttribute('aria-invalid', 'true');
    expect(f).toHaveAccessibleDescription('Unknown function SUMM');
  });
});

describe('SheetTabs', () => {
  const sheets = [
    { id: 'a', name: 'Prices' },
    { id: 'b', name: 'Stock' },
    { id: 'c', name: 'Suppliers' },
  ];

  it('is a tablist with the active sheet selected and one tab stop; add sheet', () => {
    const onAdd = vi.fn();
    render(<SheetTabs sheets={sheets} activeId="b" onSelect={() => {}} onAdd={onAdd} />);
    expect(screen.getByRole('tablist', { name: 'Sheets' })).toBeInTheDocument();
    const stock = screen.getByRole('tab', { name: 'Stock' });
    expect(stock).toHaveAttribute('aria-selected', 'true');
    expect(stock.tabIndex).toBe(0);
    expect(screen.getByRole('tab', { name: 'Prices' }).tabIndex).toBe(-1);
    fireEvent.click(screen.getByRole('button', { name: 'Add sheet' }));
    expect(onAdd).toHaveBeenCalled();
  });

  it('selects with click and the arrow keys, Home and End', () => {
    const onSelect = vi.fn();
    render(<SheetTabs sheets={sheets} activeId="a" onSelect={onSelect} />);
    fireEvent.click(screen.getByRole('tab', { name: 'Suppliers' }));
    expect(onSelect).toHaveBeenLastCalledWith('c');
    fireEvent.keyDown(screen.getByRole('tab', { name: 'Prices' }), { key: 'ArrowRight' });
    expect(onSelect).toHaveBeenLastCalledWith('b');
    fireEvent.keyDown(screen.getByRole('tab', { name: 'Prices' }), { key: 'End' });
    expect(onSelect).toHaveBeenLastCalledWith('c');
  });

  it('renames on double click: Enter commits, Escape cancels, an empty name is ignored', () => {
    const onRename = vi.fn();
    render(<SheetTabs sheets={sheets} activeId="a" onSelect={() => {}} onRename={onRename} />);
    fireEvent.doubleClick(screen.getByRole('tab', { name: 'Stock' }));
    let input = screen.getByRole('textbox', { name: 'Sheet name' });
    expect(input).toHaveValue('Stock');
    fireEvent.change(input, { target: { value: 'Stock, Kochi' } });
    fireEvent.keyDown(input, { key: 'Enter' });
    expect(onRename).toHaveBeenCalledWith('b', 'Stock, Kochi');
    expect(screen.queryByRole('textbox')).toBeNull();

    fireEvent.keyDown(screen.getByRole('tab', { name: 'Prices' }), { key: 'F2' });
    input = screen.getByRole('textbox', { name: 'Sheet name' });
    fireEvent.change(input, { target: { value: 'Changed' } });
    fireEvent.keyDown(input, { key: 'Escape' });
    expect(onRename).toHaveBeenCalledTimes(1);
    expect(screen.getByRole('tab', { name: 'Prices' })).toHaveFocus();

    fireEvent.keyDown(screen.getByRole('tab', { name: 'Prices' }), { key: 'Enter' });
    input = screen.getByRole('textbox', { name: 'Sheet name' });
    fireEvent.change(input, { target: { value: '   ' } });
    fireEvent.keyDown(input, { key: 'Enter' });
    expect(onRename).toHaveBeenCalledTimes(1);
  });

  it('drops the tab roles while a name is edited, and restores them after', () => {
    render(<SheetTabs sheets={sheets} activeId="a" onSelect={() => {}} onRename={() => {}} />);
    fireEvent.doubleClick(screen.getByRole('tab', { name: 'Stock' }));
    // a tablist may own only tabs: while the field is open the row is a group of plain buttons
    expect(screen.queryByRole('tablist')).toBeNull();
    expect(screen.queryAllByRole('tab')).toHaveLength(0);
    const group = screen.getByRole('group', { name: 'Sheets' });
    expect(within(group).getByRole('textbox', { name: 'Sheet name' })).toBeInTheDocument();
    expect(within(group).getByRole('button', { name: 'Prices' })).toHaveAttribute('aria-current', 'true');
    fireEvent.keyDown(screen.getByRole('textbox', { name: 'Sheet name' }), { key: 'Escape' });
    expect(screen.getByRole('tablist', { name: 'Sheets' })).toBeInTheDocument();
    expect(screen.getAllByRole('tab')).toHaveLength(3);
    expect(screen.getByRole('tab', { name: 'Stock' })).toHaveFocus();
  });

  it('keeps the field open and marked when a name is refused', () => {
    render(<SheetTabs sheets={sheets} activeId="a" onSelect={() => {}} onRename={() => false} />);
    fireEvent.doubleClick(screen.getByRole('tab', { name: 'Stock' }));
    const input = screen.getByRole('textbox', { name: 'Sheet name' });
    fireEvent.change(input, { target: { value: 'Prices' } });
    fireEvent.keyDown(input, { key: 'Enter' });
    expect(input).toHaveAttribute('aria-invalid', 'true');
  });

  it('opens the sheet menu by right click, the Menu key and Shift+F10', () => {
    const onContextMenu = vi.fn();
    const onSelect = vi.fn();
    render(<SheetTabs sheets={sheets} activeId="a" onSelect={onSelect} onContextMenu={onContextMenu} />);
    fireEvent.contextMenu(screen.getByRole('tab', { name: 'Stock' }), { clientX: 40, clientY: 300 });
    expect(onSelect).toHaveBeenCalledWith('b');
    expect(onContextMenu).toHaveBeenLastCalledWith('b', { x: 40, y: 300 }, 'pointer');
    fireEvent.keyDown(screen.getByRole('tab', { name: 'Prices' }), { key: 'ContextMenu' });
    expect(onContextMenu).toHaveBeenLastCalledWith('a', expect.any(Object), 'keyboard');
    fireEvent.keyDown(screen.getByRole('tab', { name: 'Prices' }), { key: 'F10', shiftKey: true });
    expect(onContextMenu).toHaveBeenCalledTimes(3);
  });
});

describe('SheetTitle and SheetGrid', () => {
  it('title: file name and app name', () => {
    render(<SheetTitle title="Spice price tracker" />);
    expect(screen.getByText('Spice price tracker').parentElement).toHaveClass('xs-stitle');
    expect(screen.getByText('· Sheets')).toHaveClass('xs-stitle-app');
  });

  it('grid: column headers, row numbers and the current cell', () => {
    render(
      <SheetGrid
        aria-label="Prices"
        columns={['A', 'B']}
        rows={[
          [{ value: 'Item', head: true }, { value: 'Qty', head: true }],
          [{ value: 'Cardamom' }, { value: '500', numeric: true }],
        ]}
        current={[1, 1]}
      />,
    );
    const table = screen.getByRole('table', { name: 'Prices' });
    expect(screen.getAllByRole('columnheader').map((c) => c.textContent)).toEqual(['Row', 'A', 'B']);
    expect(screen.getAllByRole('rowheader').map((c) => c.textContent)).toEqual(['1', '2']);
    const cell = screen.getByText('500');
    expect(cell).toHaveAttribute('data-current');
    expect(cell).toHaveAttribute('data-num');
    expect(table.closest('.xs-grid')).not.toBeNull();
  });
});

// keep act imported for React 18 strictness in older setups
void act;
