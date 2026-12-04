import * as React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, it, expect, vi } from 'vitest';
import { GroupToggle } from '../group-toggle';

describe('GroupToggle', () => {
  it('is a named button that says whether its group is open and toggles on click', () => {
    const onClick = vi.fn();
    const { rerender } = render(
      <GroupToggle expanded onClick={onClick} icon={<svg className="xs-ic" aria-hidden="true" />}>
        Today
      </GroupToggle>,
    );
    const button = screen.getByRole('button', { name: 'Today' });
    expect(button).toHaveAttribute('type', 'button');
    expect(button).toHaveAttribute('aria-expanded', 'true');
    expect(button).toHaveClass('xs-group-toggle');
    expect(button).toHaveAttribute('data-size', 'md');
    fireEvent.click(button);
    expect(onClick).toHaveBeenCalledTimes(1);
    rerender(
      <GroupToggle expanded={false} size="sm" onClick={onClick}>
        Today
      </GroupToggle>,
    );
    expect(button).toHaveAttribute('aria-expanded', 'false');
    expect(button).toHaveAttribute('data-size', 'sm');
  });

  it('can be reached and pressed with the keyboard, and not when disabled', () => {
    const onClick = vi.fn();
    render(
      <>
        <GroupToggle expanded onClick={onClick}>Unread</GroupToggle>
        <GroupToggle expanded={false} disabled onClick={onClick}>Everything else</GroupToggle>
      </>,
    );
    const open = screen.getByRole('button', { name: 'Unread' });
    open.focus();
    expect(open).toHaveFocus();
    expect(screen.getByRole('button', { name: 'Everything else' })).toBeDisabled();
    fireEvent.click(screen.getByRole('button', { name: 'Everything else' }));
    expect(onClick).not.toHaveBeenCalled();
  });
});
