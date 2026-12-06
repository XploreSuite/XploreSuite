// @vitest-environment node
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// The manifest's screenshots: a phone's (540x720, narrow) and a computer's
// (1280x720, wide), built in or uploaded by an admin, each with its form factor.

const hoisted = vi.hoisted(() => ({
  requestHeaders: {} as Record<string, string>,
  config: {} as Record<string, unknown>,
  sources: {} as Record<string, { source: string }>,
}));

vi.mock('next/headers', () => ({
  headers: async () => new Headers(hoisted.requestHeaders),
}));

// The real strings, so a missing or misnamed key fails here.
vi.mock('next-intl/server', () => ({
  getTranslations: async ({ locale, namespace }: { locale: string; namespace: string }) => {
    const messages = JSON.parse(readFileSync(join(process.cwd(), 'locales', locale, 'common.json'), 'utf8'));
    return (key: string) => {
      const value = messages[namespace]?.[key];
      if (typeof value !== 'string') throw new Error(`missing ${namespace}.${key} in ${locale}`);
      return value;
    };
  },
}));

vi.mock('@/lib/admin/config-manager', () => ({
  configManager: {
    ensureLoaded: async () => {},
    get: (key: string, fallback: unknown) => hoisted.config[key] ?? fallback,
    getAllWithSources: () => hoisted.sources,
  },
}));

type Screenshot = { src: string; sizes: string; type: string; form_factor: string };

async function screenshots(): Promise<Screenshot[]> {
  vi.resetModules();
  const { default: manifest } = await import('@/app/manifest');
  return ((await manifest()) as unknown as { screenshots: Screenshot[] }).screenshots;
}

beforeEach(() => {
  hoisted.requestHeaders = {};
  hoisted.config = {};
  hoisted.sources = {
    pwaIconUrl: { source: 'default' },
    faviconUrl: { source: 'default' },
    pwaScreenshotMobileUrl: { source: 'default' },
    pwaScreenshotDesktopUrl: { source: 'default' },
  };
});

afterEach(() => {
  vi.unstubAllEnvs();
});

describe('manifest screenshots', () => {
  it('lists the built-in phone and computer screenshots with their form factors', async () => {
    expect(await screenshots()).toEqual([
      { src: '/screenshot-540x720.png', sizes: '540x720', type: 'image/png', form_factor: 'narrow' },
      { src: '/screenshot-1280x720.png', sizes: '1280x720', type: 'image/png', form_factor: 'wide' },
    ]);
  });

  it('gives uploaded screenshots the form factor of their shape', async () => {
    hoisted.sources.pwaScreenshotMobileUrl = { source: 'admin' };
    hoisted.sources.pwaScreenshotDesktopUrl = { source: 'admin' };
    expect(await screenshots()).toEqual([
      { src: '/api/pwa-screenshot/mobile', sizes: '540x720', type: 'image/png', form_factor: 'narrow' },
      { src: '/api/pwa-screenshot/desktop', sizes: '1280x720', type: 'image/png', form_factor: 'wide' },
    ]);
  });

  it('keeps the deployment subpath and mixes an uploaded phone shot with the built-in computer one', async () => {
    vi.stubEnv('NEXT_PUBLIC_BASE_PATH', '/webmail/');
    hoisted.sources.pwaScreenshotMobileUrl = { source: 'env' };
    expect(await screenshots()).toEqual([
      { src: '/webmail/api/pwa-screenshot/mobile', sizes: '540x720', type: 'image/png', form_factor: 'narrow' },
      { src: '/webmail/screenshot-1280x720.png', sizes: '1280x720', type: 'image/png', form_factor: 'wide' },
    ]);
  });

  it('matches the sizes the screenshot route renders', async () => {
    const route = readFileSync(join(process.cwd(), 'app', 'api', 'pwa-screenshot', '[variant]', 'route.ts'), 'utf8');
    expect(route).toMatch(/mobile:\s*\{\s*width:\s*540,\s*height:\s*720/);
    expect(route).toMatch(/desktop:\s*\{\s*width:\s*1280,\s*height:\s*720/);
  });
});
