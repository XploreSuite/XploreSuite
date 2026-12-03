// SPDX-License-Identifier: AGPL-3.0-only
import { describe, it, expect, vi } from 'vitest';
import { fetchOrgAppearance, NO_ORG_APPEARANCE, parseOrgAppearance } from '../org-appearance';

describe('parseOrgAppearance', () => {
  it('keeps a known theme and the lock', () => {
    expect(parseOrgAppearance({ defaultTheme: 'bold-navy', lockTheme: true })).toEqual({ defaultTheme: 'bold-navy', lockTheme: true });
  });
  it('drops an unknown theme, and a lock without a theme', () => {
    expect(parseOrgAppearance({ defaultTheme: 'neon', lockTheme: true })).toEqual(NO_ORG_APPEARANCE);
    expect(parseOrgAppearance({ lockTheme: true })).toEqual(NO_ORG_APPEARANCE);
  });
  it('accepts anything', () => {
    for (const raw of [null, undefined, 1, 'x', [], { lockTheme: 'yes' }]) expect(parseOrgAppearance(raw)).toEqual(NO_ORG_APPEARANCE);
  });
});

const respond = (status: number, body?: unknown) =>
  vi.fn(async () => new Response(body === undefined ? null : JSON.stringify(body), { status })) as unknown as typeof fetch;

describe('fetchOrgAppearance', () => {
  it('reads the answer from the server origin', async () => {
    const f = respond(200, { defaultTheme: 'paper-ink', lockTheme: false });
    expect(await fetchOrgAppearance('https://mail.example.org', f)).toEqual({ status: 'ok', appearance: { defaultTheme: 'paper-ink', lockTheme: false } });
    expect((f as unknown as { mock: { calls: unknown[][] } }).mock.calls[0][0]).toBe('https://mail.example.org/api/xploresuite/appearance');
  });
  it('says unsupported on 404', async () => {
    expect(await fetchOrgAppearance('https://x', respond(404))).toEqual({ status: 'unsupported' });
  });
  it('reports server errors, bad JSON and network failures', async () => {
    expect((await fetchOrgAppearance('https://x', respond(500))).status).toBe('error');
    const bad = vi.fn(async () => new Response('<html>', { status: 200 })) as unknown as typeof fetch;
    expect((await fetchOrgAppearance('https://x', bad)).status).toBe('error');
    const down = vi.fn(async () => { throw new TypeError('Failed to fetch'); }) as unknown as typeof fetch;
    expect(await fetchOrgAppearance('https://x', down)).toEqual({ status: 'error', error: 'Failed to fetch' });
  });
});
