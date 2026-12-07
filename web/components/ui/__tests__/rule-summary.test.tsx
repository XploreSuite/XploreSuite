// SPDX-License-Identifier: AGPL-3.0-only
import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import { RuleChip, RuleJoin, RuleLine, RuleLines, RulePart } from '../rule-summary';

describe('RuleLines / RuleLine / RuleChip', () => {
  it('reads as the rule: keyword in its tone, then the chips and joiners in order', () => {
    const { container } = render(
      <RuleLines>
        <RuleLine keyword="If" tone="info">
          <RuleChip><RulePart tone="info">From</RulePart><RulePart muted>contains</RulePart>“acme”</RuleChip>
          <RuleJoin>and</RuleJoin>
          <RuleChip><RulePart tone="info">Subject</RulePart></RuleChip>
        </RuleLine>
        <RuleLine keyword="Then" tone="ok">
          <RuleChip><RulePart tone="ok">Move to</RulePart>“Vendors”</RuleChip>
        </RuleLine>
      </RuleLines>,
    );
    expect(container.textContent).toBe('IfFromcontains“acme”andSubjectThenMove to“Vendors”');
    expect(screen.getByText('If')).toHaveAttribute('data-tone', 'info');
    expect(screen.getByText('Then')).toHaveAttribute('data-tone', 'ok');
    expect(screen.getByText('contains')).toHaveAttribute('data-muted');
    expect(screen.getByText('and')).toHaveClass('xs-rule-join');
  });

  it('keeps a chip\'s head as its first child, so the parts can be read back', () => {
    render(<RuleChip data-testid="chip"><RulePart tone="info">From</RulePart><span>values</span></RuleChip>);
    const chip = screen.getByTestId('chip');
    expect(chip).toHaveClass('xs-rule-chip');
    expect(chip.firstElementChild).toHaveTextContent('From');
    expect(chip.lastElementChild).toHaveTextContent('values');
  });
});
