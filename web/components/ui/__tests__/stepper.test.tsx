import * as React from 'react';
import { render, screen, fireEvent, within } from '@testing-library/react';
import { describe, it, expect, vi } from 'vitest';
import { Stepper, stepState } from '../stepper';

const steps = [{ title: 'Business details' }, { title: 'GST' }, { title: 'Mailboxes' }, { title: 'Invite team' }];

describe('Stepper', () => {
  it('works out each state from the current step', () => {
    expect(stepState(0, 2)).toBe('complete');
    expect(stepState(2, 2)).toBe('current');
    expect(stepState(3, 2)).toBe('upcoming');
    expect(stepState(3, 2, 'error')).toBe('error');
  });

  it('is a named ordered list; the current step has aria-current="step"', () => {
    render(<Stepper steps={steps} current={2} aria-label="Set up" />);
    const list = screen.getByRole('list', { name: 'Set up' });
    expect(list.tagName).toBe('OL');
    const items = within(list).getAllByRole('listitem');
    expect(items.map((li) => li.getAttribute('data-state'))).toEqual(['complete', 'complete', 'current', 'upcoming']);
    expect(items[2]).toHaveAttribute('aria-current', 'step');
    expect(items[0]).not.toHaveAttribute('aria-current');
    expect(items[0]).toHaveTextContent('completed');
    expect(items[3]).toHaveTextContent('4');
  });

  it('marks an error step and says so', () => {
    render(<Stepper steps={[steps[0], { title: 'GST', state: 'error', description: 'GSTIN does not match' }]} current={1} />);
    const items = screen.getAllByRole('listitem');
    expect(items[1]).toHaveAttribute('data-state', 'error');
    expect(items[1]).toHaveTextContent('needs attention');
    expect(items[1]).toHaveTextContent('GSTIN does not match');
  });

  it('lets completed steps be revisited when onStepSelect is given', () => {
    const onStepSelect = vi.fn();
    render(<Stepper steps={steps} current={2} onStepSelect={onStepSelect} />);
    fireEvent.click(screen.getByRole('button', { name: /Business details/ }));
    expect(onStepSelect).toHaveBeenCalledWith(0);
    expect(screen.queryByRole('button', { name: /Mailboxes/ })).toBeNull();
    expect(screen.queryByRole('button', { name: /Invite team/ })).toBeNull();
  });

  it('has no buttons without onStepSelect and carries the orientation', () => {
    render(<Stepper steps={steps} current={1} orientation="vertical" size="sm" />);
    expect(screen.queryAllByRole('button')).toHaveLength(0);
    expect(screen.getByRole('list')).toHaveAttribute('data-orientation', 'vertical');
  });
});
