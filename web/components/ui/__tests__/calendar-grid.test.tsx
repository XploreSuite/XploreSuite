// SPDX-License-Identifier: AGPL-3.0-only
// The calendar grid parts (calendar-grid.tsx, styles/calendar-grid.css): the user's colour reaches the
// library as --xs-ev / --xs-ev-on, never as an inline background or colour; fills, shapes and states are
// data attributes; controls are named buttons that keep their handlers.
import * as React from 'react';
import { readFileSync } from 'fs';
import path from 'path';
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, it, expect, vi } from 'vitest';
import { AgendaRow, DayNumber, EventDot, EventReplyMarker, EventTile, GridButton, GridTaskCheck, GridTaskChip, GridTaskOpen, PanelDialog } from '../calendar-grid';

describe('EventTile', () => {
  it('is a button with the colour as custom properties and its fill, shape and states as data', () => {
    const onClick = vi.fn();
    render(
      <EventTile shape="block" fill="solid" color="#0b8043" onColor="#ffffff" selected separated cutStart dragging aria-label="Standup" onClick={onClick} className="px-1.5" />,
    );
    const tile = screen.getByRole('button', { name: 'Standup' });
    expect(tile).toHaveClass('xs-ev', 'px-1.5');
    expect(tile).toHaveAttribute('type', 'button');
    expect(tile).toHaveAttribute('data-fill', 'solid');
    expect(tile).toHaveAttribute('data-shape', 'block');
    expect(tile).toHaveAttribute('data-selected', '');
    expect(tile).toHaveAttribute('data-separated', '');
    expect(tile).toHaveAttribute('data-cut-start', '');
    expect(tile).not.toHaveAttribute('data-cut-end');
    expect(tile).toHaveAttribute('data-dragging', '');
    expect(tile.style.getPropertyValue('--xs-ev')).toBe('#0b8043');
    expect(tile.style.getPropertyValue('--xs-ev-on')).toBe('#ffffff');
    expect(tile.style.backgroundColor).toBe('');
    expect(tile.style.color).toBe('');
    fireEvent.click(tile);
    expect(onClick).toHaveBeenCalledTimes(1);
  });

  it('keeps a screen\'s own style (its place) beside the colour', () => {
    render(<EventTile shape="span" fill="tint" color="#123456" style={{ insetInlineStart: 1 }} aria-label="Trip" />);
    const tile = screen.getByRole('button', { name: 'Trip' });
    expect(tile.style.insetInlineStart).toBe('1px');
    expect(tile.style.getPropertyValue('--xs-ev')).toBe('#123456');
  });

  it('draws a preview nobody presses as a raised div', () => {
    const { container } = render(<EventTile as="div" shape="block" fill="tint" color="#123456" raised data-pending-preview>New</EventTile>);
    const tile = container.firstElementChild as HTMLElement;
    expect(tile.tagName).toBe('DIV');
    expect(tile).toHaveAttribute('data-raised', '');
    expect(tile).toHaveAttribute('data-pending-preview');
    expect(screen.queryByRole('button')).toBeNull();
  });

  it('has a small size for a phone month', () => {
    render(<EventTile shape="span" fill="off" size="xs" aria-label="Off" />);
    expect(screen.getByRole('button', { name: 'Off' })).toHaveAttribute('data-size', 'xs');
  });
});

describe('EventReplyMarker', () => {
  it('is a named button in the event colour', () => {
    const onClick = vi.fn();
    render(<EventReplyMarker color="#c2410c" onColor="#ffffff" aria-label="Reply to invitation" onClick={onClick}>?</EventReplyMarker>);
    const marker = screen.getByRole('button', { name: 'Reply to invitation' });
    expect(marker).toHaveClass('xs-ev-reply');
    expect(marker).toHaveAttribute('data-size', 'sm');
    expect(marker.style.getPropertyValue('--xs-ev')).toBe('#c2410c');
    fireEvent.click(marker);
    expect(onClick).toHaveBeenCalledTimes(1);
  });

  it('is a hidden span when there is nothing to press', () => {
    const { container } = render(<EventReplyMarker decorative color="#c2410c" data-reply-marker>?</EventReplyMarker>);
    const marker = container.firstElementChild as HTMLElement;
    expect(marker.tagName).toBe('SPAN');
    expect(marker).toHaveAttribute('aria-hidden', 'true');
    expect(marker).toHaveAttribute('data-reply-marker');
    expect(screen.queryByRole('button')).toBeNull();
  });
});

describe('EventDot', () => {
  it('is decorative, with its kind, size and dimming as data', () => {
    const { container } = render(<EventDot color="#0b8043" kind="ring" size="xs" dim />);
    const dot = container.firstElementChild as HTMLElement;
    expect(dot).toHaveClass('xs-ev-dot');
    expect(dot).toHaveAttribute('aria-hidden', 'true');
    expect(dot).toHaveAttribute('data-kind', 'ring');
    expect(dot).toHaveAttribute('data-size', 'xs');
    expect(dot).toHaveAttribute('data-dim', '');
    expect(dot.style.getPropertyValue('--xs-ev')).toBe('#0b8043');
  });

  it('takes the tile\'s colour when given none', () => {
    const { container } = render(<EventDot />);
    const dot = container.firstElementChild as HTMLElement;
    expect(dot).toHaveAttribute('data-kind', 'fill');
    expect(dot.getAttribute('style')).toBeNull();
  });
});

describe('grid task chip', () => {
  it('has a named circle and an open button, both marked when done', () => {
    const toggle = vi.fn();
    const open = vi.fn();
    render(
      <GridTaskChip color="#2563eb" size="touch" data-testid="chip">
        <GridTaskCheck done label="Mark incomplete" onClick={toggle} />
        <GridTaskOpen done onClick={open}>Renew the domain</GridTaskOpen>
      </GridTaskChip>,
    );
    const chip = screen.getByTestId('chip');
    expect(chip).toHaveClass('xs-cal-task');
    expect(chip).toHaveAttribute('data-size', 'touch');
    expect(chip.style.getPropertyValue('--xs-ev')).toBe('#2563eb');
    const check = screen.getByRole('button', { name: 'Mark incomplete' });
    expect(check).toHaveAttribute('data-done', '');
    expect(check.querySelector('.xs-cal-task-ring svg')).not.toBeNull();
    fireEvent.click(check);
    expect(toggle).toHaveBeenCalledTimes(1);
    const title = screen.getByRole('button', { name: 'Renew the domain' });
    expect(title).toHaveClass('xs-cal-task-open');
    expect(title).toHaveAttribute('data-done', '');
    fireEvent.click(title);
    expect(open).toHaveBeenCalledTimes(1);
  });

  it('draws an empty circle while the task is open', () => {
    render(<GridTaskCheck done={false} label="Mark complete" />);
    const check = screen.getByRole('button', { name: 'Mark complete' });
    expect(check).not.toHaveAttribute('data-done');
    expect(check.querySelector('svg')).toBeNull();
  });
});

describe('DayNumber', () => {
  it('is a button that opens the day, today and picked as data', () => {
    const onClick = vi.fn();
    render(<DayNumber as="button" size="xl" today selected aria-label="Monday, 7 December" aria-current="date" onClick={onClick}>7</DayNumber>);
    const day = screen.getByRole('button', { name: 'Monday, 7 December' });
    expect(day).toHaveClass('xs-cal-daynum');
    expect(day).toHaveAttribute('type', 'button');
    expect(day).toHaveAttribute('data-size', 'xl');
    expect(day).toHaveAttribute('data-variant', 'week');
    expect(day).toHaveAttribute('data-today', '');
    expect(day).toHaveAttribute('data-selected', '');
    fireEvent.click(day);
    expect(onClick).toHaveBeenCalledTimes(1);
  });

  it('is a plain span in a heading, and marks a month day of another month', () => {
    const { container } = render(<DayNumber size="xs" variant="month" outside hover>30</DayNumber>);
    const day = container.firstElementChild as HTMLElement;
    expect(day.tagName).toBe('SPAN');
    expect(day).not.toHaveAttribute('type');
    expect(day).toHaveAttribute('data-variant', 'month');
    expect(day).toHaveAttribute('data-outside', '');
    expect(day).toHaveAttribute('data-hover', '');
  });
});

describe('GridButton, AgendaRow and PanelDialog', () => {
  it('draws a grid button by variant and keeps aria-pressed', () => {
    render(<GridButton variant="toggle" aria-pressed aria-label="All days">7</GridButton>);
    const btn = screen.getByRole('button', { name: 'All days' });
    expect(btn).toHaveClass('xs-cal-btn');
    expect(btn).toHaveAttribute('data-variant', 'toggle');
    expect(btn).toHaveAttribute('aria-pressed', 'true');
    expect(btn).toHaveAttribute('type', 'button');
  });

  it('makes an agenda row one button', () => {
    const onClick = vi.fn();
    render(<AgendaRow onClick={onClick}>Standup</AgendaRow>);
    const row = screen.getByRole('button', { name: 'Standup' });
    expect(row).toHaveClass('xs-cal-agenda-row');
    fireEvent.click(row);
    expect(onClick).toHaveBeenCalledTimes(1);
  });

  it('names a full-screen editor as a modal dialog and forwards its ref', () => {
    const ref = React.createRef<HTMLDivElement>();
    render(<PanelDialog ref={ref} label="New task" className="fixed inset-0">form</PanelDialog>);
    const dialog = screen.getByRole('dialog', { name: 'New task' });
    expect(dialog).toHaveAttribute('aria-modal', 'true');
    expect(dialog).toHaveClass('xs-cal-panel', 'fixed', 'inset-0');
    expect(ref.current).toBe(dialog);
  });
});

describe('calendar-grid.css', () => {
  const css = readFileSync(path.join(process.cwd(), 'components', 'ui', 'styles', 'calendar-grid.css'), 'utf8');

  it('is imported by the library stylesheet, before the display utilities', () => {
    const lib = readFileSync(path.join(process.cwd(), 'components', 'ui', 'styles', 'xs-ui.css'), 'utf8');
    const at = lib.indexOf('@import "./calendar-grid.css"');
    expect(at).toBeGreaterThan(-1);
    expect(at).toBeLessThan(lib.indexOf('@import "./display.css"'));
  });

  it('draws every fill of an event tile from --xs-ev', () => {
    for (const fill of ['solid', 'tint', 'off', 'needs-action', 'tentative', 'text', 'dot']) {
      expect(css, fill).toContain(`.xs-ev[data-fill="${fill}"]`);
    }
    expect(css).toMatch(/\.xs-ev\[data-fill="solid"\] \{ background: var\(--xs-ev\)/);
  });

  it('sets no padding a screen\'s layout must win over on the tiles and buttons', () => {
    const rule = (sel: string) => css.match(new RegExp(`${sel.replace(/[.[\]"=]/g, '\\$&')} \\{([^}]*)\\}`))?.[1] ?? '';
    expect(rule('.xs-ev')).not.toMatch(/(^|[\s;])(padding[\w-]*|display|width|height)\s*:/);
    expect(rule('.xs-cal-btn')).not.toMatch(/(^|[\s;])(padding[\w-]*|display)\s*:/);
  });
});

describe('calendar-grid.css beside the rest of the library', () => {
  const stylesDir = path.join(__dirname, '..', 'styles');
  const classesOf = (css: string) => new Set([...css.matchAll(/\.(xs-[a-z0-9-]+)/g)].map((m) => m[1]));

  it('defines no class another library stylesheet already has (.xs-cal-caption is the date picker\'s)', async () => {
    const { readdirSync } = await import('fs');
    const own = classesOf(readFileSync(path.join(stylesDir, 'calendar-grid.css'), 'utf8'));
    const clashes: string[] = [];
    for (const file of readdirSync(stylesDir).filter((f) => f.endsWith('.css') && f !== 'calendar-grid.css' && f !== 'display.css')) {
      for (const cls of classesOf(readFileSync(path.join(stylesDir, file), 'utf8'))) {
        if (own.has(cls) && cls.startsWith('xs-cal-')) clashes.push(`${cls} (${file})`);
      }
    }
    expect(clashes).toEqual([]);
  });

  it('event-card never puts a library class on an element a container query shows (display.css makes its "hidden" win)', () => {
    const source = readFileSync(path.join(__dirname, '..', '..', 'calendar', 'event-card.tsx'), 'utf8');
    const lists = [...source.matchAll(/className="([^"]*)"/g)].map((m) => m[1].split(/\s+/));
    const offending = lists.filter((c) => c.includes('hidden') && c.some((x) => x.startsWith('xs-')) && c.some((x) => x.startsWith('@')));
    expect(offending).toEqual([]);
  });
});
