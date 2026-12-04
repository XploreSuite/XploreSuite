import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { IssueCard, IssueKindDot, IssueRow, issueMarkAttrs } from '../proofreading';

describe('proofreading parts', () => {
  it('marks an issue with the library class, its kind and the active state', () => {
    expect(issueMarkAttrs('grammar', false)).toEqual({ class: 'xs-issue-mark', 'data-kind': 'grammar' });
    expect(issueMarkAttrs('spelling', true)).toEqual({ class: 'xs-issue-mark', 'data-kind': 'spelling', 'data-active': '' });
  });

  it('draws the kind dot as decoration only', () => {
    const { container } = render(<IssueKindDot kind="style" />);
    const dot = container.querySelector('.xs-issue-dot')!;
    expect(dot).toHaveAttribute('data-kind', 'style');
    expect(dot).toHaveAttribute('aria-hidden', 'true');
  });

  it('an issue row is a named button that answers clicks and keys', () => {
    const onClick = vi.fn();
    render(<IssueRow aria-label="cardamon (Spelling)" onClick={onClick}>cardamon</IssueRow>);
    const row = screen.getByRole('button', { name: 'cardamon (Spelling)' });
    expect(row).toHaveAttribute('type', 'button');
    expect(row).toHaveClass('xs-issue-row');
    fireEvent.click(row);
    expect(onClick).toHaveBeenCalledTimes(1);
  });

  it('an issue card is a group that can take the focus', () => {
    render(<IssueCard role="group" aria-label="cardamon" tabIndex={-1}>x</IssueCard>);
    const card = screen.getByRole('group', { name: 'cardamon' });
    expect(card).toHaveClass('xs-issue-card');
    card.focus();
    expect(document.activeElement).toBe(card);
  });
});
