import * as React from 'react';
import { render, screen, fireEvent } from '@testing-library/react';
import { describe, it, expect, vi } from 'vitest';
import { TabStrip, TabButton } from '../tabs';

describe('TabStrip / TabButton (tabs without Radix)', () => {
  it('draws the TabsList look with role tablist and size', () => {
    render(
      <TabStrip aria-label="Template lists" size="sm">
        <TabButton selected>Mine</TabButton>
        <TabButton selected={false}>Team</TabButton>
      </TabStrip>,
    );
    const list = screen.getByRole('tablist', { name: 'Template lists' });
    expect(list).toHaveClass('xs-tabs-list');
    expect(list).toHaveAttribute('data-size', 'sm');
    const mine = screen.getByRole('tab', { name: 'Mine' });
    const team = screen.getByRole('tab', { name: 'Team' });
    expect(mine).toHaveClass('xs-tab');
    expect(mine).toHaveAttribute('data-state', 'active');
    expect(mine).toHaveAttribute('aria-selected', 'true');
    expect(team).toHaveAttribute('data-state', 'inactive');
    expect(team).toHaveAttribute('aria-selected', 'false');
  });

  it('makes the selected tab the tab stop unless tabIndex is given, and is a plain button', () => {
    const onClick = vi.fn();
    render(
      <TabStrip aria-label="Lists">
        <TabButton selected>One</TabButton>
        <TabButton selected={false} onClick={onClick}>Two</TabButton>
        <TabButton selected={false} tabIndex={0}>Three</TabButton>
      </TabStrip>,
    );
    expect(screen.getByRole('tab', { name: 'One' })).toHaveAttribute('tabindex', '0');
    expect(screen.getByRole('tab', { name: 'Two' })).toHaveAttribute('tabindex', '-1');
    expect(screen.getByRole('tab', { name: 'Three' })).toHaveAttribute('tabindex', '0');
    expect(screen.getByRole('tab', { name: 'Two' })).toHaveAttribute('type', 'button');
    fireEvent.click(screen.getByRole('tab', { name: 'Two' }));
    expect(onClick).toHaveBeenCalledTimes(1);
  });

  it('can be disabled', () => {
    render(
      <TabStrip aria-label="Lists">
        <TabButton selected={false} disabled>Off</TabButton>
      </TabStrip>,
    );
    expect(screen.getByRole('tab', { name: 'Off' })).toBeDisabled();
  });
});
