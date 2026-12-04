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
});
