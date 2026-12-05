import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { ReleaseStageBadge } from '../release-stage-badge';
import { XsAbout } from '../xs-about';
import { XS_VERSION } from '../xs-brand.generated';
import { releaseStage } from '@/lib/release-stage';

// Labels are keys here (the next-intl mock in vitest.setup.ts).
describe('ReleaseStageBadge', () => {
  it('marks a pre-release with its stage, in the library Badge', () => {
    render(<ReleaseStageBadge version="0.1.0-alpha.1" />);
    const badge = screen.getByTestId('release-stage-badge');
    expect(badge.textContent).toBe('alpha');
    expect(badge.getAttribute('data-slot')).toBe('badge');
    expect(badge.getAttribute('title')).toBe('hint');
  });

  it('shows nothing for a stable version', () => {
    const { container } = render(<ReleaseStageBadge version="0.1.0" />);
    expect(container.innerHTML).toBe('');
  });

  it('follows the product version in Settings > About', () => {
    render(<XsAbout />);
    const stage = releaseStage(XS_VERSION);
    const badge = screen.queryByTestId('release-stage-badge');
    if (stage) expect(badge?.textContent).toBe(stage);
    else expect(badge).toBeNull();
  });
});
