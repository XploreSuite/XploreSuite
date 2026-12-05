import { render } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import React from 'react';
import { EmailList } from '../email-list';
import { useEmailStore } from '@/stores/email-store';
import { useSettingsStore } from '@/stores/settings-store';
import type { Email } from '@/lib/jmap/types';

// The floating Compose covered the list's last row: the list keeps room under
// its last row wherever the button floats over it.

const layout = vi.hoisted(() => ({ desktop: true, embedded: false }));
vi.mock('@/hooks/use-media-query', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/hooks/use-media-query')>()),
  useIsDesktop: () => layout.desktop,
}));
vi.mock('@/hooks/use-is-embedded', () => ({ useIsEmbedded: () => layout.embedded }));
vi.mock('@/hooks/use-email-drag', () => ({
  useEmailDrag: () => ({ dragHandlers: {}, isDragging: false }),
}));
vi.mock('@/components/ui/avatar', () => ({ Avatar: () => null }));
vi.mock('@/stores/auth-store', async () => {
  const { create } = await import('zustand');
  return {
    useAuthStore: create(() => ({ client: null, identities: [], username: null, activeAccountId: 'acct-1', getClientForAccount: () => undefined })),
  };
});
vi.mock('@/stores/account-store', () => {
  const state = { accounts: [], getAccountById: () => undefined };
  return {
    useAccountStore: Object.assign(
      (selector?: (s: typeof state) => unknown) => (selector ? selector(state) : state),
      { getState: () => state },
    ),
  };
});

const MAILS: Email[] = Array.from({ length: 3 }, (_, i) => ({
  id: `m${i}`,
  threadId: `t${i}`,
  mailboxIds: { inbox: true },
  keywords: { $seen: true },
  size: 1000,
  receivedAt: new Date(Date.UTC(2026, 8, 30, 12, 0) - i * 60_000).toISOString(),
  from: [{ name: 'Alice', email: 'alice@example.com' }],
  subject: `Mail ${i}`,
  hasAttachment: false,
}));

const initialEmailState = useEmailStore.getState();
const initialSettings = useSettingsStore.getState();

beforeEach(() => {
  layout.desktop = true;
  layout.embedded = false;
  useEmailStore.setState(initialEmailState, true);
  useEmailStore.setState({ selectedMailbox: 'inbox', emails: MAILS, hasMoreEmails: false });
  useSettingsStore.setState(initialSettings, true);
  useSettingsStore.setState({ disableThreading: true } as never);
});

const room = (container: HTMLElement) => container.querySelector('[data-compose-room]');

describe('room under the list for the floating Compose', () => {
  it('is there on a desktop when Compose floats', () => {
    useSettingsStore.setState({ composePlacement: 'floating', interfaceLayout: 'default' } as never);
    const { container } = render(<EmailList emails={MAILS} />);
    expect(room(container)).not.toBeNull();
    expect(room(container)).toHaveAttribute('aria-hidden', 'true');
  });

  it('is not there on a desktop with Compose in the sidebar', () => {
    useSettingsStore.setState({ composePlacement: 'sidebar', interfaceLayout: 'default' } as never);
    const { container } = render(<EmailList emails={MAILS} />);
    expect(room(container)).toBeNull();
  });

  it("is not there on Mountain View's desktop, whose Compose is in the folder column", () => {
    useSettingsStore.setState({ composePlacement: 'floating', interfaceLayout: 'mountain-view' } as never);
    const { container } = render(<EmailList emails={MAILS} />);
    expect(room(container)).toBeNull();
  });

  it.each([
    ['a phone', { desktop: false, embedded: false }],
    ['a Pro pane', { desktop: true, embedded: true }],
  ])('is there on %s, Mountain View included', (_name, where) => {
    Object.assign(layout, where);
    for (const interfaceLayout of ['default', 'mountain-view']) {
      useSettingsStore.setState({ composePlacement: 'sidebar', interfaceLayout } as never);
      const { container, unmount } = render(<EmailList emails={MAILS} />);
      expect(room(container)).not.toBeNull();
      unmount();
    }
  });
});
