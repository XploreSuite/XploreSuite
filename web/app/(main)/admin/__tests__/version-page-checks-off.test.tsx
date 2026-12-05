import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

// The Version page shows XploreSuite's version with its release-stage badge; the plugin API version
// is only a secondary "Plugin API" line. With update checks off (the default) it says so and offers
// no "Check now", rather than failing a check.

const json = (body: unknown) => new Response(JSON.stringify(body), { status: 200, headers: { 'content-type': 'application/json' } });
const apiFetch = vi.hoisted(() => vi.fn());
vi.mock('@/lib/browser-navigation', () => ({ apiFetch, withBasePath: (p: string) => p, getPathPrefix: () => '' }));
vi.mock('next/link', () => ({ default: ({ children }: { children: React.ReactNode }) => children }));

import { VersionPage } from '../_pages/version';

const base = {
  current: '0.1.0-alpha.1', pluginApi: '1.22.1', build: 'abc', endpoint: '', defaultEndpoint: '', disabledByEnv: false,
  lastCheckedAt: null, lastSuccessAt: null, nextScheduledAt: null, status: null,
};

describe('Version page', () => {
  it('with checks off: the product version, its badge, Plugin API apart, and no Check now', async () => {
    apiFetch.mockImplementation(async () => json({ ...base, checksOff: 'no-endpoint' }));
    render(<VersionPage />);
    expect((await screen.findByTestId('running-version')).textContent).toBe('0.1.0-alpha.1');
    expect(screen.getByTestId('release-stage-badge').textContent).toBe('alpha');
    expect(screen.getByText(/Plugin API 1\.22\.1/)).toBeInTheDocument();
    expect(screen.queryByText('1.22.1')).toBeNull();
    expect(screen.getByTestId('update-checks-off').textContent).toContain('Update checks are off');
    expect(screen.queryByRole('button', { name: /Check now/ })).toBeNull();
    expect(screen.queryByText('Last checked')).toBeNull();
  });

  it('with checks on: Check now and the schedule are there', async () => {
    apiFetch.mockImplementation(async () => json({ ...base, endpoint: 'https://releases.example/', checksOff: null }));
    render(<VersionPage />);
    expect(await screen.findByRole('button', { name: /Check now/ })).toBeInTheDocument();
    expect(screen.getByText('Last checked')).toBeInTheDocument();
    expect(screen.queryByTestId('update-checks-off')).toBeNull();
  });
});
