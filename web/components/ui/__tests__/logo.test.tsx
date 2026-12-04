import * as React from 'react';
import { render, screen } from '@testing-library/react';
import { describe, it, expect } from 'vitest';
import { Logo } from '../logo';

describe('Logo', () => {
  it('is one image named XploreSuite, with the live wordmark', () => {
    const { container } = render(<Logo />);
    const img = screen.getByRole('img', { name: 'XploreSuite' });
    expect(img).toHaveClass('xs-logo');
    expect(img).toHaveAttribute('data-size', 'md');
    expect(container.querySelector('.xs-logo-wm')?.textContent).toBe('XploreSuite');
    expect(container.querySelector('.xs-logo-wm b')?.textContent).toBe('Xplore');
    const mark = container.querySelector('img.xs-logo-mark')!;
    expect(mark.getAttribute('src')).toMatch(/\/branding\/xploresuite\/mark\.svg$/);
    expect(mark).toHaveAttribute('alt', '');
  });

  it('mark only keeps the name; a product joins it; the top bar surface', () => {
    const { container, rerender } = render(<Logo markOnly size="sm" />);
    expect(screen.getByRole('img', { name: 'XploreSuite' })).toBeInTheDocument();
    expect(container.querySelector('.xs-logo-wm')).toBeNull();
    rerender(<Logo product="Admin" surface="top" />);
    const img = screen.getByRole('img', { name: 'XploreSuite Admin' });
    expect(img).toHaveAttribute('data-surface', 'top');
  });

  it('as a link it is named by the lockup', () => {
    render(<Logo href="/mail" />);
    expect(screen.getByRole('link', { name: 'XploreSuite' })).toHaveAttribute('href', '/mail');
  });
});
