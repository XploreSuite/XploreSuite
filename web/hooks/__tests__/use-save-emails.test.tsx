import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useEmailExport, useSaveEmails } from '@/hooks/use-message-file-actions';
import { setDownloadGuard } from '@/lib/download-guard';
import type { Email } from '@/lib/jmap/types';
import { useAuthStore } from '@/stores/auth-store';
import { useSettingsStore } from '@/stores/settings-store';

// Export (the message's ⋮ and its row): a download of each message as .eml, and
// "After export" for one message only.

const client = {
  fetchBlob: vi.fn(async (blobId: string) => new Blob([`raw ${blobId}`])),
  downloadBlob: vi.fn(async () => {}),
};
const mail = (id: string, subject: string) => ({ id, blobId: `blob-${id}`, subject, receivedAt: '2026-11-01T10:00:00Z', from: [{ email: 'a@example.org' }] }) as unknown as Email;

const initial = { auth: useAuthStore.getState(), settings: useSettingsStore.getState() };
beforeEach(() => {
  client.fetchBlob.mockClear();
  client.downloadBlob.mockClear();
  useAuthStore.setState({ client: client as never, activeAccountId: 'acc' });
  useSettingsStore.setState({ postExportAction: 'trash' });
});
afterEach(() => {
  setDownloadGuard(null);
  useAuthStore.setState(initial.auth, true);
  useSettingsStore.setState(initial.settings, true);
  vi.restoreAllMocks();
});

describe('saving messages', () => {
  it('is a download of each message, with "After export" only for one', async () => {
    const onDelete = vi.fn();
    const { result } = renderHook(() => useSaveEmails());
    await act(() => result.current([mail('m1', 'First'), mail('m2', 'Second')], { onDelete }));
    expect(client.downloadBlob).toHaveBeenCalledTimes(2);
    expect(client.downloadBlob.mock.calls.map((call) => (call as unknown as [string])[0])).toEqual(['blob-m1', 'blob-m2']);
    expect(onDelete).not.toHaveBeenCalled();

    const single = renderHook(() => useEmailExport());
    await act(() => single.result.current(mail('m1', 'Only'), { onDelete }));
    expect(client.downloadBlob.mock.calls[2]).toEqual(expect.arrayContaining(['blob-m1', 'message/rfc822']));
    expect(onDelete).toHaveBeenCalledTimes(1);
  });

  it('saves nothing when the device policy forbids exporting one of them', async () => {
    setDownloadGuard((kind, subject) => !(kind === 'export' && (subject as Email)?.id === 'm2'));
    const { result } = renderHook(() => useSaveEmails());
    await act(() => result.current([mail('m1', 'First'), mail('m2', 'Second')]));
    expect(client.downloadBlob).not.toHaveBeenCalled();
  });
});
