import { render, waitFor } from '@testing-library/react';
import { afterEach, describe, it, expect, vi } from 'vitest';
import { setNoThirdPartyTraffic } from '@/lib/third-party-mode';

// The mock server's sample photos are our own illustrations under
// /demo/avatars/, served by the app itself: no outside host, so they show
// whether or not third-party traffic is off (#903).

vi.mock('@/hooks/use-config', () => ({ useConfig: () => ({ devMode: true }) }));

import { Avatar } from '../avatar';
import { avatarHooks } from '@/lib/plugin-hooks';

const PEOPLE = ['anna', 'ben', 'carla', 'dirk', 'eva', 'finn', 'greta', 'hans'].map((n) => `${n}@gmail.com`);

function sampleImages(): string[] {
  const { container, unmount } = render(
    <div>
      {PEOPLE.map((email) => <Avatar key={email} name={email} email={email} />)}
      <Avatar name="Alice" email="alice@example.com" />
    </div>,
  );
  const srcs = [...container.querySelectorAll('img')].map((img) => img.getAttribute('src') ?? '');
  unmount();
  return srcs.filter((src) => src.includes('/demo/'));
}

afterEach(() => setNoThirdPartyTraffic(false));

describe('mock server sample photos', () => {
  it('are local illustrations', () => {
    const srcs = sampleImages();
    expect(srcs.length).toBeGreaterThan(0);
    for (const src of srcs) expect(src).toMatch(/^\/demo\/avatars\/\d{2}\.svg$/);
  });

  it('still show with no third-party traffic: they never leave the app', () => {
    const before = sampleImages();
    setNoThirdPartyTraffic(true);
    expect(sampleImages()).toEqual(before);
  });
});

describe('plugin avatars (Gravatar and the like)', () => {
  afterEach(() => avatarHooks.onAvatarResolve.clear());

  async function renderWithGravatar() {
    avatarHooks.onAvatarResolve.register('gravatar', (async () => 'https://www.gravatar.com/avatar/abc?d=404') as never);
    const view = render(<Avatar name="Zoe" email="zoe@corp.example.net" />);
    await new Promise((r) => setTimeout(r, 20));
    return view;
  }

  it("show the plugin's outside URL with third-party traffic allowed", async () => {
    const { container } = await renderWithGravatar();
    await waitFor(() => expect(container.querySelector('img')?.getAttribute('src')).toMatch(/gravatar\.com/));
  });

  it('fall back to initials with no third-party traffic', async () => {
    setNoThirdPartyTraffic(true);
    const { container } = await renderWithGravatar();
    expect(container.querySelector('img')).toBeNull();
    expect(container.textContent).toBe('ZO');
  });
});
