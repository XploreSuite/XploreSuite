// SPDX-FileCopyrightText: 2026 XploreSuite contributors
// SPDX-License-Identifier: AGPL-3.0-only

import { act, fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { IJMAPClient } from '@/lib/jmap/client-interface';

const mocks = vi.hoisted(() => ({
  pushWithoutContent: false,
  enableDirectPush: vi.fn(async () => ({ subscriptionId: '1' })),
}));

vi.mock('@/hooks/use-device-policy', () => ({
  useDevicePolicy: () => ({ pushWithoutContent: mocks.pushWithoutContent }),
}));
vi.mock('@/stores/auth-store', () => ({
  useAuthStore: (selector: (state: { username: string }) => unknown) => selector({ username: 'alice@example.org' }),
}));
vi.mock('@/stores/settings-store', () => ({
  useSettingsStore: { getState: () => ({ pushNotifyInboxOnly: true, notificationMutes: { accounts: [], mailboxes: {} } }) },
}));
vi.mock('@/lib/xploresuite/direct-push', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/xploresuite/direct-push')>()),
  enableDirectPush: mocks.enableDirectPush,
}));

import { XsDirectPushRows } from '../xs-direct-push-settings';

const client = { getAccountId: () => 'acc-1', getCapabilities: () => ({}) } as unknown as IJMAPClient;

describe('XsDirectPushRows', () => {
  beforeEach(() => {
    localStorage.clear();
    mocks.pushWithoutContent = false;
    mocks.enableDirectPush.mockClear();
    mocks.enableDirectPush.mockResolvedValue({ subscriptionId: '1' });
  });

  it('says the mail server sends the notifications, and offers sender and subject, on by default', () => {
    render(<XsDirectPushRows client={client} pushEnabled={false} errorText={(k) => k} />);
    expect(screen.getByText('Notifications are sent by your mail server')).toBeTruthy();
    expect(screen.getByText('Show sender and subject in notifications')).toBeTruthy();
    expect(screen.getByTestId('xs-push-previews').getAttribute('aria-checked')).toBe('true');
    expect(screen.queryByText(/relay/i, { selector: 'label,h3' })).toBeNull();
  });

  it('keeps the choice per login and applies it to the server at once while push is on', async () => {
    render(<XsDirectPushRows client={client} pushEnabled errorText={(k) => k} />);
    await act(async () => { fireEvent.click(screen.getByTestId('xs-push-previews')); });
    expect(localStorage.getItem('xs.push.directPreviews.v1.acc-1')).toBe('0');
    expect(mocks.enableDirectPush).toHaveBeenCalledWith(expect.objectContaining({ client, accountLabel: 'alice@example.org', inboxOnly: true }));
    expect(screen.getByTestId('xs-push-previews').getAttribute('aria-checked')).toBe('false');
  });

  it('only stores the choice while push is off', async () => {
    render(<XsDirectPushRows client={client} pushEnabled={false} errorText={(k) => k} />);
    await act(async () => { fireEvent.click(screen.getByTestId('xs-push-previews')); });
    expect(localStorage.getItem('xs.push.directPreviews.v1.acc-1')).toBe('0');
    expect(mocks.enableDirectPush).not.toHaveBeenCalled();
  });

  it('puts the switch back and says why when the server refuses the change', async () => {
    mocks.enableDirectPush.mockRejectedValueOnce(new Error('server down'));
    render(<XsDirectPushRows client={client} pushEnabled errorText={(k) => k} />);
    await act(async () => { fireEvent.click(screen.getByTestId('xs-push-previews')); });
    expect(screen.getByRole('alert').textContent).toContain('server down');
    expect(screen.getByTestId('xs-push-previews').getAttribute('aria-checked')).toBe('true');
    expect(localStorage.getItem('xs.push.directPreviews.v1.acc-1')).toBeNull();
  });

  it('is off and locked when the organisation keeps sender and subject out', () => {
    mocks.pushWithoutContent = true;
    render(<XsDirectPushRows client={client} pushEnabled errorText={(k) => k} />);
    expect(screen.getByText('Your organisation keeps sender and subject out of notifications.')).toBeTruthy();
    const toggle = screen.getByTestId('xs-push-previews');
    expect(toggle.getAttribute('aria-checked')).toBe('false');
    expect((toggle as HTMLButtonElement).disabled).toBe(true);
  });
});
