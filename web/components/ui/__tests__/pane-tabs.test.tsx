import * as React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { DropZone, PaneTab, PaneTabStrip } from '../pane-tabs';

describe('PaneTabStrip / PaneTab', () => {
  it('draws a tablist of tabs, the selected one in the tab order', () => {
    render(
      <PaneTabStrip aria-label="Open tabs">
        <PaneTab label="Inbox" selected />
        <PaneTab label="GST returns" />
      </PaneTabStrip>,
    );
    const strip = screen.getByRole('tablist', { name: 'Open tabs' });
    expect(strip).toHaveClass('xs-panetabs');
    const [inbox, gst] = screen.getAllByRole('tab');
    expect(inbox).toHaveAttribute('aria-selected', 'true');
    expect(inbox).toHaveAttribute('tabindex', '0');
    expect(inbox).toHaveClass('xs-panetab');
    expect(gst).toHaveAttribute('aria-selected', 'false');
    expect(gst).toHaveAttribute('tabindex', '-1');
    expect(screen.getByText('GST returns')).toHaveAttribute('title', 'GST returns');
  });

  it('marks the focused pane only on its selected tab', () => {
    render(
      <PaneTabStrip>
        <PaneTab label="Inbox" selected focused />
        <PaneTab label="Calendar" focused />
      </PaneTabStrip>,
    );
    const [inbox, cal] = screen.getAllByRole('tab');
    expect(inbox).toHaveAttribute('data-focused');
    expect(cal).not.toHaveAttribute('data-focused');
  });

  it('closes from its mark without activating the tab, and has no mark when not closable', () => {
    const onClick = vi.fn();
    const onClose = vi.fn();
    const { container } = render(
      <PaneTabStrip>
        <PaneTab label="Invoice 2214" selected onClick={onClick} onClose={onClose} closeLabel="Close tab" />
        <PaneTab label="Inbox" />
      </PaneTabStrip>,
    );
    const marks = container.querySelectorAll('[data-pane-tab-close]');
    expect(marks).toHaveLength(1);
    fireEvent.click(marks[0]);
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(onClick).not.toHaveBeenCalled();
  });

  // axe nested-interactive: a tab holds nothing focusable; the close mark is for the mouse, Delete closes.
  it('holds nothing interactive: the close mark is hidden from assistive tech and not focusable', () => {
    const { container } = render(
      <PaneTabStrip>
        <PaneTab label="Inbox" selected />
        <PaneTab label="Quote" onClose={() => {}} closeLabel="Close tab" />
      </PaneTabStrip>,
    );
    expect(screen.queryAllByRole('button')).toHaveLength(0);
    for (const tab of screen.getAllByRole('tab')) {
      expect(tab.querySelector('button, a[href], input, select, textarea, [tabindex]')).toBeNull();
    }
    const mark = container.querySelector('[data-pane-tab-close]')!;
    expect(mark).toHaveAttribute('aria-hidden', 'true');
    expect(mark).toHaveAttribute('title', 'Close tab');
  });

  it('closes a closable tab with Delete and says so; other keys and unclosable tabs are left alone', () => {
    const onClose = vi.fn();
    const onKeyDown = vi.fn();
    render(
      <PaneTabStrip>
        <PaneTab label="Inbox" selected aria-keyshortcuts="Alt+Shift+ArrowLeft" />
        <PaneTab label="Quote" onClose={onClose} onKeyDown={onKeyDown} aria-keyshortcuts="Alt+Shift+ArrowLeft" />
      </PaneTabStrip>,
    );
    const [inbox, quote] = screen.getAllByRole('tab');
    expect(quote).toHaveAttribute('aria-keyshortcuts', 'Alt+Shift+ArrowLeft Delete');
    expect(inbox).toHaveAttribute('aria-keyshortcuts', 'Alt+Shift+ArrowLeft');
    fireEvent.keyDown(quote, { key: 'Backspace' });
    fireEvent.keyDown(quote, { key: 'Delete', shiftKey: true });
    expect(onClose).not.toHaveBeenCalled();
    fireEvent.keyDown(quote, { key: 'Delete' });
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(onKeyDown).toHaveBeenCalledTimes(3);
    fireEvent.keyDown(inbox, { key: 'Delete' });
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("lets the screen's own key handler take Delete first", () => {
    const onClose = vi.fn();
    render(
      <PaneTabStrip>
        <PaneTab label="Quote" selected onClose={onClose} onKeyDown={(e) => e.preventDefault()} />
      </PaneTabStrip>,
    );
    fireEvent.keyDown(screen.getByRole('tab'), { key: 'Delete' });
    expect(onClose).not.toHaveBeenCalled();
  });

  it('passes keys and drag handlers through and shows drop markers', () => {
    const onKeyDown = vi.fn();
    const { rerender } = render(
      <PaneTabStrip dropOver>
        <PaneTab label="Inbox" selected drop="before" onKeyDown={onKeyDown} draggable data-tab-id="inbox" />
      </PaneTabStrip>,
    );
    const tab = screen.getByRole('tab');
    expect(screen.getByRole('tablist')).toHaveAttribute('data-drop-over');
    expect(tab).toHaveAttribute('data-drop', 'before');
    expect(tab).toHaveAttribute('draggable', 'true');
    expect(tab).toHaveAttribute('data-tab-id', 'inbox');
    fireEvent.keyDown(tab, { key: 'ArrowRight' });
    expect(onKeyDown).toHaveBeenCalled();
    rerender(
      <PaneTabStrip>
        <PaneTab label="Inbox" selected drop={null} />
      </PaneTabStrip>,
    );
    expect(screen.getByRole('tab')).not.toHaveAttribute('data-drop');
    expect(screen.getByRole('tablist')).not.toHaveAttribute('data-drop-over');
  });

  it('draws the drop zone hidden from assistive technology', () => {
    const { container } = render(<DropZone className="absolute" />);
    const zone = container.firstElementChild!;
    expect(zone).toHaveClass('xs-dropzone');
    expect(zone).toHaveAttribute('aria-hidden', 'true');
  });
});
