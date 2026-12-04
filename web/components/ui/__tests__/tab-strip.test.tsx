import * as React from 'react';
import { render, screen, fireEvent } from '@testing-library/react';
import { describe, it, expect, vi } from 'vitest';
import { TabStrip, TabButton, TabPanel, TabsCount } from '../tabs';

/** Three lists the way a screen drives them: it keeps the selection, TabStrip moves focus and clicks. */
function Lists({ disabledTeam = false, dir }: { disabledTeam?: boolean; dir?: 'rtl' }) {
  const lists = ['mine', 'team', 'org'];
  const [current, setCurrent] = React.useState('mine');
  return (
    <div dir={dir} style={dir ? { direction: 'rtl' } : undefined}>
      <TabStrip aria-label="Template lists" size="sm">
        {lists.map((id) => (
          <TabButton
            key={id}
            id={`tab-${id}`}
            selected={current === id}
            controls="lists-panel"
            disabled={id === 'team' && disabledTeam}
            onClick={() => setCurrent(id)}
          >
            {id} <TabsCount>2</TabsCount>
          </TabButton>
        ))}
      </TabStrip>
      <TabPanel id="lists-panel" labelledBy={`tab-${current}`}>Templates of {current}</TabPanel>
    </div>
  );
}

const tab = (name: string) => screen.getByRole('tab', { name: `${name} 2` });

describe('TabStrip / TabButton / TabPanel (tabs a screen drives itself)', () => {
  it('has the tabs roles, the TabsList look and the panel named by its tab', () => {
    render(<Lists />);
    const list = screen.getByRole('tablist', { name: 'Template lists' });
    expect(list).toHaveClass('xs-tabs-list');
    expect(list).toHaveAttribute('data-size', 'sm');
    expect(tab('mine')).toHaveClass('xs-tab');
    expect(tab('mine')).toHaveAttribute('data-state', 'active');
    expect(tab('mine')).toHaveAttribute('aria-selected', 'true');
    expect(tab('team')).toHaveAttribute('aria-selected', 'false');
    expect(tab('team')).toHaveAttribute('data-state', 'inactive');
    expect(tab('mine')).toHaveAttribute('aria-controls', 'lists-panel');
    const panel = screen.getByRole('tabpanel');
    expect(panel).toHaveClass('xs-tabs-panel');
    expect(panel).toHaveAttribute('aria-labelledby', 'tab-mine');
    expect(panel).toHaveAttribute('tabindex', '0');
  });

  it('keeps one tab stop, the selected tab (roving tabindex)', () => {
    render(<Lists />);
    expect(tab('mine')).toHaveAttribute('tabindex', '0');
    expect(tab('team')).toHaveAttribute('tabindex', '-1');
    fireEvent.click(tab('org'));
    expect(tab('org')).toHaveAttribute('tabindex', '0');
    expect(tab('mine')).toHaveAttribute('tabindex', '-1');
    expect(screen.getByRole('tabpanel')).toHaveAttribute('aria-labelledby', 'tab-org');
  });

  it('moves focus and selection at once with Right / Left (wrapping), Down / Up, Home and End', () => {
    render(<Lists />);
    tab('mine').focus();
    fireEvent.keyDown(tab('mine'), { key: 'ArrowRight' });
    expect(document.activeElement).toBe(tab('team'));
    expect(tab('team')).toHaveAttribute('aria-selected', 'true');
    fireEvent.keyDown(tab('team'), { key: 'End' });
    expect(document.activeElement).toBe(tab('org'));
    expect(tab('org')).toHaveAttribute('aria-selected', 'true');
    fireEvent.keyDown(tab('org'), { key: 'ArrowRight' });
    expect(tab('mine')).toHaveAttribute('aria-selected', 'true');
    fireEvent.keyDown(tab('mine'), { key: 'ArrowLeft' });
    expect(tab('org')).toHaveAttribute('aria-selected', 'true');
    fireEvent.keyDown(tab('org'), { key: 'Home' });
    expect(tab('mine')).toHaveAttribute('aria-selected', 'true');
    fireEvent.keyDown(tab('mine'), { key: 'ArrowDown' });
    expect(tab('team')).toHaveAttribute('aria-selected', 'true');
    fireEvent.keyDown(tab('team'), { key: 'ArrowUp' });
    expect(tab('mine')).toHaveAttribute('aria-selected', 'true');
    expect(document.activeElement).toBe(tab('mine'));
  });

  it('swaps Left and Right in right-to-left', () => {
    render(<Lists dir="rtl" />);
    tab('mine').focus();
    fireEvent.keyDown(tab('mine'), { key: 'ArrowLeft' });
    expect(tab('team')).toHaveAttribute('aria-selected', 'true');
    expect(document.activeElement).toBe(tab('team'));
    fireEvent.keyDown(tab('team'), { key: 'ArrowRight' });
    expect(tab('mine')).toHaveAttribute('aria-selected', 'true');
  });

  it('skips a disabled tab', () => {
    render(<Lists disabledTeam />);
    expect(tab('team')).toBeDisabled();
    tab('mine').focus();
    fireEvent.keyDown(tab('mine'), { key: 'ArrowRight' });
    expect(tab('org')).toHaveAttribute('aria-selected', 'true');
  });

  it("leaves other keys alone and lets the screen's own onKeyDown prevent the move", () => {
    const onKeyDown = vi.fn((e: React.KeyboardEvent) => { if (e.key === 'End') e.preventDefault(); });
    render(
      <TabStrip aria-label="Lists" onKeyDown={onKeyDown}>
        <TabButton selected>One</TabButton>
        <TabButton selected={false}>Two</TabButton>
      </TabStrip>,
    );
    const one = screen.getByRole('tab', { name: 'One' });
    one.focus();
    fireEvent.keyDown(one, { key: 'End' });
    expect(document.activeElement).toBe(one);
    fireEvent.keyDown(one, { key: 'a' });
    expect(document.activeElement).toBe(one);
    expect(onKeyDown).toHaveBeenCalledTimes(2);
    expect(one).toHaveAttribute('type', 'button');
  });
});
