import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { Banner, Callout } from '../banner';

describe('Banner / Callout', () => {
  it('draws its variant and layout as data attributes, the variant icon hidden from readers', () => {
    const { container } = render(<Banner variant="warning">Storage almost full</Banner>);
    const el = container.firstElementChild as HTMLElement;
    expect(el).toHaveClass('xs-banner');
    expect(el).toHaveAttribute('data-variant', 'warning');
    expect(el).toHaveAttribute('data-layout', 'bar');
    expect(el.querySelector('.xs-banner-ic')).toHaveAttribute('aria-hidden', 'true');
    expect(screen.getByText('Storage almost full')).toBeInTheDocument();
  });

  it('has no close button unless dismissible; the named one calls onDismiss', () => {
    const { rerender } = render(<Banner>Text</Banner>);
    expect(screen.queryByRole('button')).toBeNull();
    const onDismiss = vi.fn();
    rerender(<Banner onDismiss={onDismiss} dismissLabel="Not now">Text</Banner>);
    fireEvent.click(screen.getByRole('button', { name: 'Not now' }));
    expect(onDismiss).toHaveBeenCalledTimes(1);
  });

  it('uses the translated Close when no label is given, and runs its actions', () => {
    const act = vi.fn();
    render(<Banner onDismiss={() => {}} actions={<button type="button" onClick={act}>Install</button>}>Install the app</Banner>);
    expect(screen.getByRole('button', { name: 'close' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Install' }));
    expect(act).toHaveBeenCalledTimes(1);
  });

  it('is a card with a heading as a Callout, and passes role and label through', () => {
    render(<Callout variant="tip" title="Welcome" role="complementary" aria-label="Welcome">Tips</Callout>);
    const region = screen.getByRole('complementary', { name: 'Welcome' });
    expect(region).toHaveAttribute('data-layout', 'callout');
    expect(screen.getByRole('heading', { name: 'Welcome' })).toBeInTheDocument();
  });

  it('can drop the icon and mark itself dismissed', () => {
    const { container } = render(<Banner icon={false} dismissed variant="danger">Offline</Banner>);
    const el = container.firstElementChild as HTMLElement;
    expect(el.querySelector('.xs-banner-ic')).toBeNull();
    expect(el).toHaveAttribute('data-dismissed');
  });
});
