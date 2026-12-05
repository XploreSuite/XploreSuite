import { afterEach, describe, expect, it, vi } from 'vitest';

// With update checks off on the server (the default), the browser asks the status route once and
// then stops polling: no hourly requests for an answer that cannot change.

const apiFetch = vi.hoisted(() => vi.fn(async () => Response.json({ checksOff: true, status: null, lastCheckedAt: null, lastSuccessAt: null })));
vi.mock('@/lib/browser-navigation', () => ({ apiFetch }));

afterEach(() => {
  vi.useRealTimers();
  apiFetch.mockClear();
});

describe('update store with checks off', () => {
  it('stops polling after the first answer and does not start again', async () => {
    vi.useFakeTimers();
    const { useUpdateStore } = await import('@/stores/update-store');
    useUpdateStore.getState().startPolling();
    await vi.waitFor(() => expect(useUpdateStore.getState().checksOff).toBe(true));
    expect(apiFetch).toHaveBeenCalledTimes(1);

    await vi.advanceTimersByTimeAsync(2 * 60 * 60 * 1000);
    useUpdateStore.getState().startPolling();
    await vi.advanceTimersByTimeAsync(60 * 60 * 1000);
    expect(apiFetch).toHaveBeenCalledTimes(1);
    expect(useUpdateStore.getState().status).toBeNull();
  });
});
