import { render } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { MvTopBarSkeleton } from '../shell';

// The Mountain View top bar as the pages draw it (components/layout/mv-top-bar.tsx).

describe('MvTopBarSkeleton', () => {
  it('has no menu button, brand, app grid or account avatar: those are the suite bar\'s, above it', () => {
    const bar = render(<MvTopBarSkeleton />).container.firstElementChild!;
    expect(bar.querySelector('.tabler-icon-menu-2, .tabler-icon-menu')).toBeNull();
    // the sidebar's column first, so the search starts where the list does (MvTopBar)
    expect(bar.firstElementChild).toHaveClass('w-[var(--mv-rail-peek-w)]');
    // the cluster ends with Settings: no app grid, no avatar after it
    expect(bar.querySelector('.tabler-icon-grid-3x3, .tabler-icon-grid-dots')).toBeNull();
    expect(bar.lastElementChild!.lastElementChild?.querySelector('.tabler-icon-settings')).not.toBeNull();
    expect(bar.querySelector('.rounded-full.w-8.h-8')).toBeNull();
  });
});
