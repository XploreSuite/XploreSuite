import { describe, expect, it } from 'vitest';
import { LEGACY_PREFIX } from '@/lib/legacy-names';
import { FakeCaches, loadWorker } from './sw-harness';

// public/sw.js moves its caches from the names older versions gave them
// (lib/legacy-names.ts) before it reads them.

const ORIGIN = 'https://mail.example.com';

async function withOld(): Promise<FakeCaches> {
  const caches = new FakeCaches();
  const state = await caches.open(`${LEGACY_PREFIX}-sw-state-v1`);
  await state.put(`/__${LEGACY_PREFIX}/offline-shell`, new Response(JSON.stringify({ on: true })));
  await state.put(`/__${LEGACY_PREFIX}/client-builds`, new Response(JSON.stringify({ tab: 'old-build' })));
  const push = await caches.open(`${LEGACY_PREFIX}-push-state-v1`);
  await push.put(`${ORIGIN}/__push-state/prefs`, new Response('{"sound":false}'));
  await caches.open(`${LEGACY_PREFIX}-shell-gone-build`);
  await caches.open(`${LEGACY_PREFIX}-shell-old-build`);
  return caches;
}

describe('the worker moves the old caches', () => {
  it('on activation: entries to the new caches, private keys to the new path, old caches gone', async () => {
    const caches = await withOld();
    const w = loadWorker({ buildId: 'b2', caches, clients: [{ id: 'tab' }] });
    await w.dispatch('activate');

    const names = await caches.keys();
    expect(names).not.toContain(`${LEGACY_PREFIX}-sw-state-v1`);
    expect(names).not.toContain(`${LEGACY_PREFIX}-push-state-v1`);
    // A build no open tab runs goes; the old build an open tab still runs stays.
    expect(names).not.toContain(`${LEGACY_PREFIX}-shell-gone-build`);
    expect(names).toContain(`${LEGACY_PREFIX}-shell-old-build`);

    const state = await caches.open('xploresuite-sw-state-v1');
    expect(await (await state.match('/__xploresuite/offline-shell'))!.json()).toEqual({ on: true });
    const push = await caches.open('xploresuite-push-state-v1');
    expect(await (await push.match(`${ORIGIN}/__push-state/prefs`))!.text()).toBe('{"sound":false}');
  });

  it('keeps what the new cache already has', async () => {
    const caches = await withOld();
    await (await caches.open('xploresuite-push-state-v1')).put(`${ORIGIN}/__push-state/prefs`, new Response('{"sound":true}'));
    const w = loadWorker({ buildId: 'b2', caches, clients: [] });
    await w.dispatch('activate');
    const push = await caches.open('xploresuite-push-state-v1');
    expect(await (await push.match(`${ORIGIN}/__push-state/prefs`))!.text()).toBe('{"sound":true}');
  });

  it('a background sync registered under the old tag still flushes the outbox', async () => {
    const messages: unknown[] = [];
    const tab = { id: 'one', url: `${ORIGIN}/mail`, postMessage: (m: unknown) => messages.push(m) };
    const w = loadWorker({ buildId: 'b2', caches: new FakeCaches(), clients: [tab] });
    await w.dispatch('sync', { tag: `${LEGACY_PREFIX}-outbox` });
    expect(messages).toEqual([{ kind: 'outbox-flush' }]);
  });

  it('the shipped worker does not spell the old word', async () => {
    const { readFileSync } = await import('node:fs');
    const { join } = await import('node:path');
    const source = readFileSync(join(process.cwd(), 'public', 'sw.js'), 'utf8');
    // Comments aside (they are stripped from the bundle): code only.
    const code = source.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:"'])\/\/.*$/gm, '$1');
    // (X-Bulwark-* request headers are the server protocol, allowed by tests/brand_check.py.)
    expect(code).not.toMatch(/stalwart|(?<!x-)bulwark/i);
  });
});
