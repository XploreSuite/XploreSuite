// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { NextRequest } from 'next/server';
import { XS_VERSION } from '@/components/xploresuite/xs-brand.generated';

// XploreSuite builds ship with the update check off: no release endpoint by default, so the server
// asks nobody, the browser stops polling, and the admin sees "Update checks are off", not an error.
// The version shown is XploreSuite's (brand/brand.json); the plugin API version is a side line.

vi.mock('@/lib/admin/session', () => ({ requireAdminAuth: async () => ({ session: { sub: 'admin' } }) }));
vi.mock('@/lib/admin/third-party-mode', () => ({ isNoThirdPartyTrafficOn: async () => false }));
vi.mock('@/lib/auth/instance-details', () => ({ canSeeInstanceDetails: async () => true }));
vi.mock('@/lib/logger', () => ({ logger: { warn: () => {}, error: () => {}, info: () => {}, debug: () => {} } }));

import { GET as updateStatus } from '@/app/api/system/update-status/route';
import { GET as adminVersion, POST as adminCheck } from '@/app/api/admin/version/route';
import { checkOnce, startScheduler, stopScheduler, updateChecksOff } from '@/lib/version-check';

const req = (url: string, init?: RequestInit) => new NextRequest(`http://127.0.0.1${url}`, init as never);
const fetchSpy = vi.fn(async () => new Response('{}'));
let dir: string;

beforeEach(() => {
  dir = mkdtempSync(path.join(tmpdir(), 'xs-update-checks-off-'));
  vi.stubEnv('VERSION_CHECK_DATA_DIR', dir);
  vi.stubEnv('NEXT_PUBLIC_APP_VERSION', '1.22.1');
  // The defaults: no URL and no switch set.
  delete process.env.BULWARK_UPDATE_CHECK_URL;
  delete process.env.BULWARK_UPDATE_CHECK;
  fetchSpy.mockClear();
  vi.stubGlobal('fetch', fetchSpy);
});

afterEach(async () => {
  await stopScheduler();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  rmSync(dir, { recursive: true, force: true });
});

describe('update checks with the default configuration', () => {
  it('are off, and nothing is asked or scheduled', async () => {
    expect(await updateChecksOff()).toBe('no-endpoint');
    expect(await checkOnce()).toMatchObject({ ok: false, off: 'no-endpoint' });
    await startScheduler();
    expect(fetchSpy).not.toHaveBeenCalled();
    // No schedule was stored either: the scheduler did not start.
    expect(readdirSync(dir)).toEqual([]);
  });

  it('BULWARK_UPDATE_CHECK=off wins over a configured endpoint', async () => {
    vi.stubEnv('BULWARK_UPDATE_CHECK_URL', 'https://releases.example/');
    vi.stubEnv('BULWARK_UPDATE_CHECK', 'off');
    expect(await updateChecksOff()).toBe('disabled-by-env');
    expect(await checkOnce()).toMatchObject({ ok: false, off: 'disabled-by-env' });
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('the status route tells the browser to stop polling', async () => {
    const body = await (await updateStatus(req('/api/system/update-status'))).json();
    expect(body).toMatchObject({ checksOff: true, status: null });
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('the admin route shows the product version, the plugin API apart, and why checks are off', async () => {
    const body = await (await adminVersion(req('/api/admin/version'))).json();
    expect(body.current).toBe(XS_VERSION);
    expect(body.current).not.toBe('1.22.1');
    expect(body.pluginApi).toBe('1.22.1');
    expect(body.checksOff).toBe('no-endpoint');

    const check = await (await adminCheck(req('/api/admin/version', { method: 'POST', body: JSON.stringify({ action: 'check-now' }) }))).json();
    expect(check).toMatchObject({ ok: false, off: 'no-endpoint' });
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('an operator endpoint turns them on, and the check sends the product version', async () => {
    vi.stubEnv('BULWARK_UPDATE_CHECK_URL', 'https://releases.example/check');
    fetchSpy.mockImplementationOnce(async () => Response.json({
      schema: 1, current: XS_VERSION, latest: XS_VERSION, updateAvailable: false, severity: 'none',
      url: null, advisory: null, checkedAt: new Date().toISOString(),
    }));
    expect(await updateChecksOff()).toBeNull();
    expect((await checkOnce()).ok).toBe(true);
    const asked = new URL(String((fetchSpy.mock.calls[0] as unknown[])[0]));
    expect(asked.host).toBe('releases.example');
    expect(asked.searchParams.get('v')).toBe(XS_VERSION);
  });
});
