import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import React from 'react';

/**
 * Message > Move to… in a message window: before item 7 only the desktop app's
 * native menu opened the folder dialog there. The window's Move menu now ends
 * with Move to…, which opens the dialog the main window uses (move-to-dialog.tsx);
 * a folder picked there moves the message and closes the window, as any move
 * out of a message window does.
 */

const viewerProps = vi.hoisted(() => ({ current: null as Record<string, unknown> | null }));
vi.mock('@/components/email/email-viewer', () => ({
  EmailViewer: (props: Record<string, unknown>) => {
    viewerProps.current = props;
    return null;
  },
}));
vi.mock('@/components/error', () => ({
  ErrorBoundary: ({ children }: { children: React.ReactNode }) => React.createElement(React.Fragment, null, children),
  EmailViewerErrorFallback: () => null,
}));
vi.mock('next-intl', () => ({ useTranslations: () => (key: string) => key, useLocale: () => 'en' }));
vi.mock('@/stores/toast-store', () => ({ toast: { error: () => {}, success: () => {} } }));
vi.mock('@/hooks/use-confirm-dialog', () => ({ useConfirmDialog: () => ({ dialogProps: {}, confirm: async () => true }) }));
vi.mock('@/components/ui/confirm-dialog', () => ({ ConfirmDialog: () => null }));

const calls = vi.hoisted(() => ({ order: [] as string[], moved: [] as unknown[][] }));
vi.mock('@/lib/popout/moved-undo', () => ({
  offerMoveUndo: async (kind: string) => {
    calls.order.push(`offer:${kind}`);
  },
}));
const role = vi.hoisted(() => ({ popout: true }));
vi.mock('@/lib/popout/window-role', async (importOriginal) => ({
  ...await importOriginal<typeof import('@/lib/popout/window-role')>(),
  isPopoutWindow: () => role.popout,
}));

function selectorStore<T extends object>(state: T) {
  const hook = (sel?: (s: T) => unknown) => (typeof sel === 'function' ? sel(state) : state);
  hook.getState = () => state;
  return hook;
}

const auth = vi.hoisted(() => ({ state: { client: null as unknown, activeAccountId: 'alice', getClientForAccount: () => undefined } }));
vi.mock('@/stores/auth-store', () => ({ useAuthStore: selectorStore(auth.state) }));

const MESSAGE = vi.hoisted(() => ({
  id: 'm1',
  threadId: 't1',
  mailboxIds: { inbox: true },
  keywords: { $seen: true },
  from: [{ email: 'sam@example.org', name: 'Sam' }],
  to: [{ email: 'me@example.org' }],
  subject: 'Launch day!',
  bodyValues: { '1': { value: 'Hi' } },
  textBody: [{ partId: '1', type: 'text/plain' }],
  htmlBody: [{ partId: '1', type: 'text/plain' }],
  attachments: [],
}));
vi.mock('@/stores/email-store', () => ({
  resolveEmailBlobContext: (_email: unknown, client: unknown) => ({ client }),
  restoreBatchesFor: (emails: Array<{ id: string; mailboxIds: Record<string, boolean> }>, client: unknown) =>
    [{ client, points: emails.map((e) => ({ id: e.id, mailboxIds: e.mailboxIds, seen: true })) }],
  bulkDeleteIsPermanent: () => false,
  useEmailStore: selectorStore({
    fetchEmailContent: async () => MESSAGE,
    deleteEmail: async () => true,
    // The JMAP move (Email/set mailboxIds), as the store does it.
    moveToMailbox: async (...args: unknown[]) => {
      calls.order.push('moved');
      calls.moved.push(args);
      return true;
    },
    markAsRead: async () => true,
    toggleStar: async () => true,
    setEmailKeywordsLocal: () => {},
    mailboxes: [
      { id: 'inbox', role: 'inbox', name: 'Inbox', myRights: { mayAddItems: true } },
      { id: 'projects', role: null, name: 'Projects', myRights: { mayAddItems: true } },
    ],
    emails: [],
    selectedEmail: null,
    selectedMailbox: 'inbox',
  }),
}));
vi.mock('@/stores/identity-store', () => ({ useIdentityStore: selectorStore({ identities: [] }) }));
vi.mock('@/stores/settings-store', () => ({ useSettingsStore: selectorStore({}) }));
vi.mock('@/stores/pro-tab-store', () => ({ useProTabStore: selectorStore({ openComposeTab: () => {}, closeTab: () => {}, updateTabTitle: () => {} }) }));

import { ProEmailView } from '../pro-email-tab-body';

async function open() {
  const client = { getEmail: vi.fn().mockResolvedValue(MESSAGE), getUsername: () => 'me@example.org', getAccountId: () => 'a' };
  const onClose = vi.fn(() => calls.order.push('closed'));
  render(<ProEmailView emailId="m1" client={client as never} clientAccountId="alice" onClose={onClose} />);
  await waitFor(() => expect(viewerProps.current?.email).toBeTruthy());
  return { client, onClose };
}

beforeEach(() => {
  viewerProps.current = null;
  calls.order = [];
  calls.moved = [];
  role.popout = true;
});

describe('Move to… in a message window', () => {
  it('is offered to the window\'s Move menu', async () => {
    await open();
    expect(viewerProps.current!.onOpenMoveDialog).toBeTypeOf('function');
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('opens the folder dialog, and the folder picked there moves the message and closes the window', async () => {
    const { client } = await open();

    act(() => (viewerProps.current!.onOpenMoveDialog as () => void)());
    const dialog = screen.getByRole('dialog', { name: 'move_to_dialog' });
    expect(dialog).toBeTruthy();
    // The same folders the window's Move menu lists.
    expect(screen.getByTestId('move-to:inbox')).toBeTruthy();

    fireEvent.click(screen.getByTestId('move-to:projects'));

    await waitFor(() => expect(calls.order).toEqual(['moved', 'offer:move', 'closed']));
    expect(calls.moved[0][0]).toBe(client);
    expect(calls.moved[0][1]).toBe('m1');
    expect(calls.moved[0][2]).toBe('projects');
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('Escape closes the dialog and moves nothing', async () => {
    await open();
    act(() => (viewerProps.current!.onOpenMoveDialog as () => void)());
    const dialog = screen.getByRole('dialog', { name: 'move_to_dialog' });

    fireEvent.keyDown(dialog, { key: 'Escape' });

    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(calls.order).toEqual([]);
  });

  it('is not added in a tab of the main window, which has the command palette for it', async () => {
    role.popout = false;
    await open();
    expect(viewerProps.current!.onOpenMoveDialog).toBeUndefined();
  });
});
