import * as React from 'react';
import { render, screen, fireEvent } from '@testing-library/react';
import { describe, it, expect } from 'vitest';
import { Tabs, TabsContent, TabsCount, TabsList, TabsTrigger } from '../tabs';

describe('Tabs (library look)', () => {
  it('draws with the xs classes, size and count, and switches panels', () => {
    render(
      <Tabs defaultValue="open">
        <TabsList aria-label="Quotes" size="sm">
          <TabsTrigger value="open">
            Open <TabsCount>4</TabsCount>
          </TabsTrigger>
          <TabsTrigger value="won">Won</TabsTrigger>
          <TabsTrigger value="old" disabled>
            Archived
          </TabsTrigger>
        </TabsList>
        <TabsContent value="open">Open quotes</TabsContent>
        <TabsContent value="won">Won quotes</TabsContent>
      </Tabs>,
    );
    const list = screen.getByRole('tablist', { name: 'Quotes' });
    expect(list).toHaveClass('xs-tabs-list');
    expect(list).toHaveAttribute('data-size', 'sm');
    const open = screen.getByRole('tab', { name: 'Open 4' });
    expect(open).toHaveClass('xs-tab');
    expect(open).toHaveAttribute('data-state', 'active');
    expect(screen.getByRole('tabpanel')).toHaveClass('xs-tabs-panel');
    expect(screen.getByRole('tab', { name: 'Archived' })).toBeDisabled();
    fireEvent.mouseDown(screen.getByRole('tab', { name: 'Won' }), { button: 0 });
    expect(screen.getByRole('tabpanel')).toHaveTextContent('Won quotes');
  });

  it('points aria-controls only at panels that exist (navigation tabs have none)', () => {
    render(
      <Tabs defaultValue="open">
        <TabsList aria-label="Quotes">
          <TabsTrigger value="open">Open</TabsTrigger>
          <TabsTrigger value="won">Won</TabsTrigger>
          <TabsTrigger value="nav">Elsewhere</TabsTrigger>
        </TabsList>
        <TabsContent value="open">Open quotes</TabsContent>
        <TabsContent value="won">Won quotes</TabsContent>
      </Tabs>,
    );
    const open = screen.getByRole('tab', { name: 'Open' });
    expect(open).toHaveAttribute('aria-controls', screen.getByRole('tabpanel').id);
    // an inactive tab with a panel keeps its reference (the panel mounts when it is chosen)
    expect(screen.getByRole('tab', { name: 'Won' })).toHaveAttribute('aria-controls');
    expect(screen.getByRole('tab', { name: 'Elsewhere' })).not.toHaveAttribute('aria-controls');
  });

  it('has no aria-controls at all when the tabs are navigation without panels', () => {
    render(
      <Tabs defaultValue="mail">
        <TabsList aria-label="Notifications">
          <TabsTrigger value="mail">Mail</TabsTrigger>
          <TabsTrigger value="calendar">Calendar</TabsTrigger>
        </TabsList>
      </Tabs>,
    );
    for (const tab of screen.getAllByRole('tab')) expect(tab).not.toHaveAttribute('aria-controls');
    expect(screen.getByRole('tab', { name: 'Mail' })).toHaveAttribute('aria-selected', 'true');
  });

  it("keeps a caller's aria-controls that points at a panel outside TabsContent", () => {
    render(
      <>
        <Tabs defaultValue="primary">
          <TabsList aria-label="Inbox categories">
            <TabsTrigger value="primary" aria-controls="message-list">Primary</TabsTrigger>
            <TabsTrigger value="updates">Updates</TabsTrigger>
          </TabsList>
        </Tabs>
        <div id="message-list" role="tabpanel">rows</div>
      </>,
    );
    expect(screen.getByRole('tab', { name: 'Primary' })).toHaveAttribute('aria-controls', 'message-list');
    expect(screen.getByRole('tab', { name: 'Updates' })).not.toHaveAttribute('aria-controls');
  });
});
