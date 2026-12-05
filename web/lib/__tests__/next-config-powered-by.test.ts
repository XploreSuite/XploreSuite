import { afterEach, describe, expect, it, vi } from 'vitest';
import type { NextConfig } from 'next';
import { getPathMatch } from 'next/dist/shared/lib/router/utils/path-match';

async function loadConfig(): Promise<NextConfig> {
  vi.resetModules();
  const { default: config } = await import('../../next.config');
  return config;
}

afterEach(() => {
  vi.resetModules();
});

describe('X-Powered-By header', () => {
  it('is not sent at all: neither Next.js nor any product is named', async () => {
    const config = await loadConfig();
    const rules = (await config.headers?.()) ?? [];
    const poweredBy = rules.flatMap((rule) =>
      rule.headers
        .filter((header) => header.key.toLowerCase() === 'x-powered-by')
        .map((header) => ({ source: rule.source, value: header.value }))
    );

    expect(config.poweredByHeader).toBe(false);
    expect(poweredBy).toEqual([]);
  });

  it('no header rule names an upstream host', async () => {
    const config = await loadConfig();
    const rules = (await config.headers?.()) ?? [];
    const values = rules.flatMap((rule) => rule.headers.map((header) => `${header.key}: ${header.value}`));
    expect(values.filter((value) => /bulwark/i.test(value))).toEqual([]);
  });

  it('the catch-all rule matches the root, pages, API routes and static files', () => {
    const match = getPathMatch('/:path*');
    for (const path of ['/', '/en/mail', '/api/config', '/_next/static/chunks/main.js']) {
      expect(match(path), path).not.toBe(false);
    }
  });
});
