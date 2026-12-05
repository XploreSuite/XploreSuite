// @vitest-environment node
import { afterAll, describe, expect, it, vi } from 'vitest';
import {
  DEFAULT_RELAY_BASE_URL,
  resolveActiveRelayUrl,
  resolveDefaultRelayUrl,
  resolvePushRelayOptions,
} from '@/lib/push-relays';

// There is no built-in relay by default any more (lib/push-relays.ts); these tests are about a
// build that names one with NEXT_PUBLIC_PUSH_RELAY_URL, here the upstream relay host, which the
// no-third-party mode must still keep out. Set before lib/push-relays is imported.
vi.hoisted(() => { process.env.NEXT_PUBLIC_PUSH_RELAY_URL = 'https://notifications.relay.bulwarkmail.org'; });
afterAll(() => { delete process.env.NEXT_PUBLIC_PUSH_RELAY_URL; });

describe('without NEXT_PUBLIC_PUSH_RELAY_URL', () => {
  it('has no built-in relay: none is offered and none is the default', async () => {
    const saved = process.env.NEXT_PUBLIC_PUSH_RELAY_URL;
    delete process.env.NEXT_PUBLIC_PUSH_RELAY_URL;
    try {
      vi.resetModules();
      const relays = await import('@/lib/push-relays');
      expect(relays.DEFAULT_RELAY_BASE_URL).toBe('');
      expect(relays.resolvePushRelayOptions({})).toEqual([]);
      expect(relays.resolveDefaultRelayUrl({})).toBe('');
      const own = { pushRelays: [{ label: 'Own', url: 'https://push.corp.example' }] };
      expect(relays.resolvePushRelayOptions(own)).toEqual([{ label: 'Own', url: 'https://push.corp.example' }]);
      // The admin's relay is then the default, and what a user with no pick of their own gets.
      expect(relays.resolveDefaultRelayUrl(own)).toBe('https://push.corp.example');
      expect(relays.resolveActiveRelayUrl(own, '')).toBe('https://push.corp.example');
    } finally {
      process.env.NEXT_PUBLIC_PUSH_RELAY_URL = saved;
      vi.resetModules();
    }
  });
});

describe('resolvePushRelayOptions', () => {
  it('always offers the built-in relay first', () => {
    const options = resolvePushRelayOptions({});
    expect(options).toEqual([
      { label: 'notifications.relay.bulwarkmail.org', url: DEFAULT_RELAY_BASE_URL },
    ]);
  });

  it('appends admin relays and labels unlabelled ones by host', () => {
    const options = resolvePushRelayOptions({
      pushRelays: [
        { label: 'Company', url: 'https://push.company.example/' },
        { label: '  ', url: 'https://push.other.example' },
      ],
    });

    expect(options.slice(1)).toEqual([
      { label: 'Company', url: 'https://push.company.example' },
      { label: 'push.other.example', url: 'https://push.other.example' },
    ]);
  });

  it('drops invalid and duplicate relays', () => {
    const options = resolvePushRelayOptions({
      pushRelays: [
        { label: 'Empty', url: '' },
        { label: 'Not a URL', url: 'push.company.example' },
        { label: 'Dupe', url: DEFAULT_RELAY_BASE_URL },
      ],
    });

    expect(options).toHaveLength(1);
  });

  it('keeps a legacy single-URL policy selectable', () => {
    const options = resolvePushRelayOptions({ pushRelayUrl: 'https://legacy.example' });
    expect(options.map((o) => o.url)).toEqual([DEFAULT_RELAY_BASE_URL, 'https://legacy.example']);
  });
});

describe('resolveActiveRelayUrl', () => {
  const policy = {
    pushRelays: [{ label: 'Company', url: 'https://push.company.example' }],
    pushRelayUrl: 'https://push.company.example',
  };

  it('uses the admin default when the user has not chosen', () => {
    expect(resolveActiveRelayUrl(policy, '')).toBe('https://push.company.example');
    expect(resolveDefaultRelayUrl({})).toBe(DEFAULT_RELAY_BASE_URL);
  });

  it('honors a user choice that the policy still offers', () => {
    expect(resolveActiveRelayUrl(policy, DEFAULT_RELAY_BASE_URL)).toBe(DEFAULT_RELAY_BASE_URL);
  });

  it('ignores a user choice the policy does not offer', () => {
    expect(resolveActiveRelayUrl(policy, 'https://attacker.example')).toBe(
      'https://push.company.example',
    );
  });

  it('pins users to the default when the admin locked the choice', () => {
    expect(
      resolveActiveRelayUrl({ ...policy, pushRelayUrlLocked: true }, DEFAULT_RELAY_BASE_URL),
    ).toBe('https://push.company.example');
  });
});
