import * as React from 'react';
import { render, screen } from '@testing-library/react';
import { describe, it, expect } from 'vitest';
import { ListBar } from '../list-bar';

describe('ListBar', () => {
  it('draws a strip with the library class and passes roles and labels through', () => {
    render(
      <ListBar role="group" aria-label="Filters" data-testid="bar" className="flex px-4">
        <button type="button">Open</button>
      </ListBar>,
    );
    const bar = screen.getByRole('group', { name: 'Filters' });
    expect(bar).toHaveClass('xs-list-bar', 'flex', 'px-4');
    expect(bar).toHaveAttribute('data-slot', 'list-bar');
    expect(bar).not.toHaveAttribute('data-tone');
    expect(screen.getByRole('button', { name: 'Open' })).toBeInTheDocument();
  });

  it('marks the table-head tone and forwards its ref', () => {
    const ref = React.createRef<HTMLDivElement>();
    render(<ListBar ref={ref} tone="head" data-testid="head">From</ListBar>);
    expect(screen.getByTestId('head')).toHaveAttribute('data-tone', 'head');
    expect(ref.current).toBe(screen.getByTestId('head'));
  });
});
