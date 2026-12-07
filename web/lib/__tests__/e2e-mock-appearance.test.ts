// @vitest-environment node
//
// The e2e emulator answers the organisation appearance (web/lib/xploresuite/org-appearance.ts, the
// server contract): GET /api/xploresuite/appearance, no sign-in, 200, Cache-Control: no-cache,
// application/json, none set unless a test sets it (POST /__xs-mock/appearance) until the next reset.
// The server listens on 127.0.0.1 only.
import type { AddressInfo } from 'node:net';
import type { Server as HttpServer } from 'node:http';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { fetchOrgAppearance } from '@/lib/xploresuite/org-appearance';
import { appearanceOf, createXsStalwart } from '../../e2e/support/xs-stalwart.mjs';

let http: HttpServer;
let base: string;

beforeEach(async () => {
  http = createXsStalwart({ entries: new Map([['index.html', Buffer.from('<!doctype html>')]]), prefixes: ['/webmail'], oauthClientId: 'xploresuite-web' });
  await new Promise<void>((done) => http.listen(0, '127.0.0.1', done));
  base = `http://127.0.0.1:${(http.address() as AddressInfo).port}`;
});
afterEach(() => new Promise<void>((done) => http.close(() => done())));

const post = (path: string, body?: unknown) =>
  fetch(`${base}${path}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body) });

describe('GET /api/xploresuite/appearance', () => {
  it('answers 200, no-cache JSON with none set (no 404), without a sign-in', async () => {
    const res = await fetch(`${base}/api/xploresuite/appearance`);
    expect(res.status).toBe(200);
    expect(res.headers.get('cache-control')).toBe('no-cache');
    expect(res.headers.get('content-type')).toContain('application/json');
    expect(await res.json()).toEqual({ defaultTheme: null, lockTheme: false });
  });

  it("is what the web app's reader takes as the organisation's (none set)", async () => {
    expect(await fetchOrgAppearance(base)).toEqual({ status: 'ok', appearance: { defaultTheme: null, lockTheme: false } });
  });

  it('a test sets a theme and a lock; reset puts back none', async () => {
    expect((await post('/__xs-mock/appearance', { defaultTheme: 'bold-navy', lockTheme: true })).status).toBe(200);
    expect(await (await fetch(`${base}/api/xploresuite/appearance`)).json()).toEqual({ defaultTheme: 'bold-navy', lockTheme: true });
    expect(await fetchOrgAppearance(base)).toEqual({ status: 'ok', appearance: { defaultTheme: 'bold-navy', lockTheme: true } });
    await post('/__xs-mock/reset');
    expect(await (await fetch(`${base}/api/xploresuite/appearance`)).json()).toEqual({ defaultTheme: null, lockTheme: false });
  });
});

describe('appearanceOf', () => {
  it('keeps the contract shape: a string theme or null, a boolean lock', () => {
    expect(appearanceOf({ defaultTheme: 'paper-ink', lockTheme: true, extra: 1 })).toEqual({ defaultTheme: 'paper-ink', lockTheme: true });
    expect(appearanceOf({ defaultTheme: 3, lockTheme: 'yes' })).toEqual({ defaultTheme: null, lockTheme: false });
    expect(appearanceOf(null)).toEqual({ defaultTheme: null, lockTheme: false });
    expect(appearanceOf({ defaultTheme: '' })).toEqual({ defaultTheme: null, lockTheme: false });
  });
});
