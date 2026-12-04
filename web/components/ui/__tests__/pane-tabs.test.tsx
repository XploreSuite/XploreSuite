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

  it('closes without activating the tab, and has no close button when not closable', () => {
    const onClick = vi.fn();
    const onClose = vi.fn();
    render(
      <PaneTabStrip>
        <PaneTab label="Invoice 2214" selected onClick={onClick} onClose={onClose} closeLabel="Close tab" />
        <PaneTab label="Inbox" />
      </PaneTabStrip>,
    );
    const close = screen.getByRole('button', { name: 'Close tab' });
    expect(close).toHaveAttribute('tabindex', '0');
    fireEvent.click(close);
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(onClick).not.toHaveBeenCalled();
    expect(screen.getAllByRole('button')).toHaveLength(1);
  });

  it('keeps the close button of an inactive tab out of the tab order', () => {
    render(
      <PaneTabStrip>
        <PaneTab label="Inbox" selected />
        <PaneTab label="Quote" onClose={() => {}} closeLabel="Close tab" />
      </PaneTabStrip>,
    );
    expect(screen.getByRole('button', { name: 'Close tab' })).toHaveAttribute('tabindex', '-1');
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
