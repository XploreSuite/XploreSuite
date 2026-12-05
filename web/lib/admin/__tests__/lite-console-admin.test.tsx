import { act, renderHook, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import fixtureSchema from '@/e2e/support/fixtures/admin-schema.json';

// Lite: whether the open login may open the admin console, by the console's own calls and rule
// (lib/admin/lite-console-admin.ts). The schema is the e2e emulator's (web/e2e/support/fixtures).

vi.mock('@/lib/lite', async (importOriginal) => ({ ...(await importOriginal<object>()), IS_LITE: true }));

const {
  checkLiteConsoleAdmin,
  clearLiteConsoleAdmin,
  consoleDeps,
  liteConsoleAdmin,
  useLiteConsoleAdmin,
} = await import('../lite-console-admin');
const { useAuthStore } = await import('@/stores/auth-store');

const ADMIN = ['domainGet', 'domainQuery', 'domainCreate', 'domainUpdate', 'domainDestroy', 'systemSettingsGet', 'systemSettingsUpdate'];

/**
 * The fixture with the account's own layout, as Stalwart's schema has it: a personal-only object
 * (app passwords) beside objects every account reads (its mailboxes).
 */
const withAccountPages = () => {
  const schema = structuredClone(fixtureSchema) as typeof fixtureSchema & { objects: Record<string, unknown> };
  schema.objects['x:AppPassword'] = { type: 'object', description: 'App passwords', permissionPrefix: 'appPassword' };
  schema.objects['Mailbox'] = { type: 'object', description: 'Mailboxes', permissionPrefix: 'jmapMailbox' };
  (schema.layouts as unknown[]).push({
    name: 'Account',
    icon: 'user',
    items: [
      { link: { name: 'Mailboxes', icon: 'inbox', viewName: 'Mailbox' } },
      { link: { name: 'App passwords', icon: 'key', viewName: 'x:AppPassword' } },
    ],
  });
  return schema;
};

function deps(over: { account?: () => Promise<{ permissions?: unknown }>; schema?: () => Promise<unknown> } = {}) {
  const fetchAccountInfo = vi.fn(over.account ?? (async () => ({ permissions: ADMIN })));
  const fetchSchema = vi.fn(over.schema ?? (async () => fixtureSchema));
  return {
    fetchAccountInfo,
    fetchSchema,
    async build() {
      const real = await consoleDeps();
      return { ...real, fetchAccountInfo, fetchSchema, idle: async () => {} };
    },
  };
}

const forbidden = async () => {
  throw Object.assign(new Error('Forbidden'), { status: 403 });
};

beforeEach(() => {
  clearLiteConsoleAdmin();
  sessionStorage.clear();
  useAuthStore.setState({ isAuthenticated: true, accessToken: 'tok', activeAccountId: 'admin@example.test', username: 'admin@example.test' } as never);
});

describe('checkLiteConsoleAdmin', () => {
  it('a plain account stops after /api/account (refused): no schema call', async () => {
    const d = deps({ account: forbidden });
    expect(await checkLiteConsoleAdmin(await d.build())).toBe(false);
    expect(d.fetchSchema).not.toHaveBeenCalled();
  });

  it('no permissions: not an admin, no schema call', async () => {
    const d = deps({ account: async () => ({ permissions: [] }) });
    expect(await checkLiteConsoleAdmin(await d.build())).toBe(false);
    expect(d.fetchSchema).not.toHaveBeenCalled();
  });

  it('an admin whose permissions reach a management layout: shown', async () => {
    const d = deps();
    expect(await checkLiteConsoleAdmin(await d.build())).toBe(true);
    expect(d.fetchSchema).toHaveBeenCalledOnce();
  });

  it('a server waiting for its first-run setup (bootstrap only): shown, the console opens its wizard', async () => {
    const d = deps({ account: async () => ({ permissions: ['bootstrapGet', 'bootstrapUpdate'] }) });
    expect(await checkLiteConsoleAdmin(await d.build())).toBe(true);
  });

  it('permissions that reach no layout: hidden', async () => {
    const d = deps({ account: async () => ({ permissions: ['emailSend', 'jmapEmailGet'] }) });
    expect(await checkLiteConsoleAdmin(await d.build())).toBe(false);
    expect(d.fetchSchema).toHaveBeenCalledOnce();
  });

  it('the account\'s own layout does not make an admin, whatever it reaches there (instance A: rahul)', async () => {
    const plain = ['appPasswordGet', 'appPasswordCreate', 'jmapMailboxGet', 'jmapMailboxQuery'];
    const d = deps({ account: async () => ({ permissions: plain }), schema: async () => withAccountPages() });
    expect(await checkLiteConsoleAdmin(await d.build())).toBe(false);
    const admin = deps({ account: async () => ({ permissions: [...plain, ...ADMIN] }), schema: async () => withAccountPages() });
    expect(await checkLiteConsoleAdmin(await admin.build())).toBe(true);
  });

  it('an admin layout that also links a personal-only object still makes an admin; the personal link alone does not', async () => {
    // Management links x:AccountPassword (managing others' passwords) beside x:Domain; the account's
    // own layout links more personal-only objects, so it stays the one set aside
    const schema = () => {
      const s = withAccountPages();
      s.objects['x:AccountPassword'] = { type: 'object', description: 'Passwords', permissionPrefix: 'accountPassword' };
      const layouts = s.layouts as unknown as { name: string; items: unknown[] }[];
      layouts.find((l) => l.name === 'Management')!.items.unshift({ link: { name: 'Passwords', icon: 'key', viewName: 'x:AccountPassword' } });
      layouts.find((l) => l.name === 'Account')!.items.push({ link: { name: 'Password', icon: 'lock', viewName: 'x:AccountPassword' } });
      return s;
    };
    const plain = ['appPasswordGet', 'accountPasswordGet', 'accountPasswordUpdate', 'jmapMailboxGet', 'jmapMailboxQuery'];
    const user = deps({ account: async () => ({ permissions: plain }), schema: async () => schema() });
    expect(await checkLiteConsoleAdmin(await user.build())).toBe(false);
    const admin = deps({ account: async () => ({ permissions: [...plain, ...ADMIN] }), schema: async () => schema() });
    expect(await checkLiteConsoleAdmin(await admin.build())).toBe(true);
    const domainsOnly = deps({ account: async () => ({ permissions: [...plain, 'domainGet', 'domainQuery'] }), schema: async () => schema() });
    expect(await checkLiteConsoleAdmin(await domainsOnly.build())).toBe(true);
  });

  it.each([
    ['/api/account fails', { account: async () => { throw new Error('network'); } }],
    ['/api/account answers no JSON object', { account: async () => null as never }],
    ['/api/schema fails', { schema: async () => { throw new Error('500'); } }],
    ['/api/schema is not a schema', { schema: async () => ({}) }],
  ])('an error (%s): hidden', async (_why, over) => {
    expect(await checkLiteConsoleAdmin(await deps(over).build())).toBe(false);
  });

  it('waits for idle before the schema', async () => {
    const order: string[] = [];
    const d = deps({ schema: async () => { order.push('schema'); return fixtureSchema; } });
    const built = await d.build();
    await checkLiteConsoleAdmin({ ...built, idle: async () => { order.push('idle'); } });
    expect(order).toEqual(['idle', 'schema']);
  });
});

describe('one answer per account for the session', () => {
  it('is asked once, shared by callers meanwhile, then kept in memory and sessionStorage', async () => {
    const d = deps();
    const build = vi.fn(() => d.build());
    const [a, b] = await Promise.all([liteConsoleAdmin('acc-a', build), liteConsoleAdmin('acc-a', build)]);
    expect([a, b]).toEqual([true, true]);
    expect(await liteConsoleAdmin('acc-a', build)).toBe(true);
    expect(d.fetchAccountInfo).toHaveBeenCalledOnce();
    expect(JSON.parse(sessionStorage.getItem('xs-lite-console-admin')!)).toEqual({ key: 'acc-a', admin: true });
  });

  it('another account is asked again', async () => {
    const d = deps();
    await liteConsoleAdmin('acc-a', () => d.build());
    await liteConsoleAdmin('acc-b', () => d.build());
    expect(d.fetchAccountInfo).toHaveBeenCalledTimes(2);
  });

  it('clearing forgets it: asked again', async () => {
    const d = deps();
    await liteConsoleAdmin('acc-a', () => d.build());
    clearLiteConsoleAdmin();
    expect(sessionStorage.getItem('xs-lite-console-admin')).toBeNull();
    await liteConsoleAdmin('acc-a', () => d.build());
    expect(d.fetchAccountInfo).toHaveBeenCalledTimes(2);
  });

  it('a failed load of the console code is "not an admin"', async () => {
    expect(await liteConsoleAdmin('acc-a', async () => { throw new Error('chunk'); })).toBe(false);
  });
});

describe('useLiteConsoleAdmin', () => {
  it('is false while asking, true once the console would open', async () => {
    let release!: () => void;
    const gate = new Promise<void>((r) => { release = r; });
    const d = deps({ account: async () => { await gate; return { permissions: ADMIN }; } });
    const { result } = renderHook(() => useLiteConsoleAdmin(() => d.build()));
    expect(result.current).toBe(false);
    await act(async () => { release(); });
    await waitFor(() => expect(result.current).toBe(true));
  });

  it.each([
    ['refused', forbidden],
    ['failed', async () => { throw new Error('network'); }],
  ])('stays false when /api/account is %s', async (_why, account) => {
    const d = deps({ account });
    const { result } = renderHook(() => useLiteConsoleAdmin(() => d.build()));
    await waitFor(() => expect(d.fetchAccountInfo).toHaveBeenCalled());
    await act(async () => {});
    expect(result.current).toBe(false);
  });

  it('asks nothing before the login has its bearer token', async () => {
    useAuthStore.setState({ accessToken: null } as never);
    const d = deps();
    const { result } = renderHook(() => useLiteConsoleAdmin(() => d.build()));
    await act(async () => {});
    expect(result.current).toBe(false);
    expect(d.fetchAccountInfo).not.toHaveBeenCalled();
  });

  it('starts from the kept answer (no flash, no second call)', async () => {
    const d = deps();
    await liteConsoleAdmin('admin@example.test', () => d.build());
    const { result } = renderHook(() => useLiteConsoleAdmin(() => d.build()));
    expect(result.current).toBe(true);
    expect(d.fetchAccountInfo).toHaveBeenCalledOnce();
  });

  it('signing out forgets the answer and hides Admin', async () => {
    const d = deps();
    const { result } = renderHook(() => useLiteConsoleAdmin(() => d.build()));
    await waitFor(() => expect(result.current).toBe(true));
    act(() => useAuthStore.setState({ isAuthenticated: false, accessToken: null } as never));
    expect(result.current).toBe(false);
    expect(sessionStorage.getItem('xs-lite-console-admin')).toBeNull();
  });

  it('another account: its own answer, not the last one\'s', async () => {
    const admin = deps();
    const { result } = renderHook(() => useLiteConsoleAdmin(() => admin.build()));
    await waitFor(() => expect(result.current).toBe(true));
    act(() => useAuthStore.setState({ username: 'user@example.test', activeAccountId: 'user@example.test' } as never));
    expect(result.current).toBe(false);
  });

  it('keeps its answer while a restore fills in the account id (asked once)', async () => {
    useAuthStore.setState({ activeAccountId: null } as never);
    const d = deps();
    const { result } = renderHook(() => useLiteConsoleAdmin(() => d.build()));
    await waitFor(() => expect(result.current).toBe(true));
    act(() => useAuthStore.setState({ activeAccountId: 'acc-1' } as never));
    await act(async () => {});
    expect(result.current).toBe(true);
    expect(d.fetchAccountInfo).toHaveBeenCalledOnce();
  });
});
