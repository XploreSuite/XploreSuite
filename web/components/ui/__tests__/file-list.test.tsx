import * as React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, it, expect, vi } from 'vitest';
import { ColumnSortButton, DropOverlay, FileItem, FileItemThumb, ItemCheck, Marquee, TileButton } from '../file-list';

describe('FileItem', () => {
  it('names its kind and states as data attributes and passes the rest through', () => {
    const ref = React.createRef<HTMLDivElement>();
    const onClick = vi.fn();
    const { rerender } = render(
      <FileItem ref={ref} kind="row" role="row" aria-selected data-resource="a.txt" className="px-4" onClick={onClick}>a.txt</FileItem>,
    );
    const row = screen.getByRole('row');
    expect(ref.current).toBe(row);
    expect(row).toHaveClass('xs-fileitem', 'px-4');
    expect(row).toHaveAttribute('data-kind', 'row');
    expect(row).toHaveAttribute('aria-selected', 'true');
    expect(row).toHaveAttribute('data-resource', 'a.txt');
    for (const a of ['data-drop', 'data-focused', 'data-cut']) expect(row).not.toHaveAttribute(a);
    fireEvent.click(row);
    expect(onClick).toHaveBeenCalledOnce();

    rerender(<FileItem kind="folder" role="row" dropTarget focused cut>a</FileItem>);
    expect(row).toHaveAttribute('data-kind', 'folder');
    for (const a of ['data-drop', 'data-focused', 'data-cut']) expect(row).toHaveAttribute(a, '');
  });

  it('draws a tile preview area', () => {
    render(<FileItemThumb data-testid="thumb" className="aspect-[4/3]" />);
    expect(screen.getByTestId('thumb')).toHaveClass('xs-fileitem-thumb', 'aspect-[4/3]');
  });
});

describe('ItemCheck', () => {
  it('is a named native checkbox button whose press does not reach the item', () => {
    const onToggle = vi.fn();
    const onItemClick = vi.fn();
    const onItemDouble = vi.fn();
    const { rerender } = render(
      <div onClick={onItemClick} onDoubleClick={onItemDouble}>
        <ItemCheck checked={false} label="Select a.txt" onToggle={onToggle} data-item-action className="opacity-0" />
      </div>,
    );
    const box = screen.getByRole('checkbox', { name: 'Select a.txt' });
    expect(box.tagName).toBe('BUTTON');
    expect(box).toHaveAttribute('type', 'button');
    expect(box).toHaveAttribute('aria-checked', 'false');
    expect(box).toHaveAttribute('data-item-action');
    expect(box).toHaveClass('xs-item-check', 'opacity-0');
    expect(box.querySelector('.xs-checkbox')).toHaveAttribute('data-state', 'unchecked');
    fireEvent.click(box);
    fireEvent.doubleClick(box);
    expect(onToggle).toHaveBeenCalledOnce();
    expect(onItemClick).not.toHaveBeenCalled();
    expect(onItemDouble).not.toHaveBeenCalled();

    rerender(
      <div onClick={onItemClick}>
        <ItemCheck checked label="Select a.txt" onToggle={onToggle} />
      </div>,
    );
    expect(box).toHaveAttribute('aria-checked', 'true');
    expect(box.querySelector('.xs-checkbox')).toHaveAttribute('data-state', 'checked');
  });
});

describe('ColumnSortButton', () => {
  it('shows the direction arrow only on the active column and passes clicks', () => {
    const onClick = vi.fn();
    const { rerender } = render(<ColumnSortButton label="Name" onClick={onClick} />);
    const btn = screen.getByRole('button', { name: 'Name' });
    expect(btn).toHaveClass('xs-sort-btn');
    expect(btn).toHaveAttribute('type', 'button');
    expect(btn).not.toHaveAttribute('data-active');
    expect(btn.querySelector('svg')).toBeNull();
    fireEvent.click(btn);
    expect(onClick).toHaveBeenCalledOnce();
    rerender(<ColumnSortButton label="Name" active direction="desc" onClick={onClick} />);
    expect(btn).toHaveAttribute('data-active', '');
    expect(btn.querySelector('svg')).toHaveAttribute('aria-hidden', 'true');
  });
});

describe('TileButton, DropOverlay, Marquee', () => {
  it('draws a tile that is one button', () => {
    const onClick = vi.fn();
    render(<TileButton title="team@example.org" className="p-3" onClick={onClick}>Team</TileButton>);
    const tile = screen.getByRole('button', { name: 'Team' });
    expect(tile).toHaveClass('xs-tile-btn', 'p-3');
    expect(tile).toHaveAttribute('type', 'button');
    fireEvent.click(tile);
    expect(onClick).toHaveBeenCalledOnce();
  });

  it('draws the drop message on its card, with the icon above it', () => {
    render(<DropOverlay data-testid="drop" className="absolute inset-2" icon={<svg data-testid="ic" />}>Drop to upload</DropOverlay>);
    const overlay = screen.getByTestId('drop');
    expect(overlay).toHaveClass('xs-drop-overlay', 'absolute', 'inset-2');
    const card = overlay.querySelector('.xs-drop-overlay-card')!;
    expect(card).toContainElement(screen.getByTestId('ic'));
    expect(screen.getByText('Drop to upload').tagName).toBe('P');
  });

  it('draws a decorative marquee where the screen puts it', () => {
    render(<Marquee data-testid="band" className="absolute z-20" style={{ left: 4, width: 10 }} />);
    const band = screen.getByTestId('band');
    expect(band).toHaveClass('xs-marquee', 'absolute', 'z-20');
    expect(band).toHaveAttribute('aria-hidden', 'true');
    expect(band.style.width).toBe('10px');
  });
});
