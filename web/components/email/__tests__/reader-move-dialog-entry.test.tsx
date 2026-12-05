import { render, act, fireEvent, screen, within } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import type { Email, Mailbox } from '@/lib/jmap/types';
import { useSettingsStore } from '@/stores/settings-store';

// Message > Move to… in a message window (item 7 follow-up): the host passes
// onOpenMoveDialog and the reader's Move menu ends with Move to…, which opens the
// folder dialog. Without it (the main window, which has the command palette)
// the menu is as before. The next-intl mock returns the key.

vi.mock('@/hooks/use-media-query', () => ({
  useDeviceDetection: () => ({ isMobile: false, isTablet: false, isDesktop: true }),
  useMediaQuery: () => false,
  useIsMobile: () => false,
}));
vi.mock('@/components/plugins/plugin-actions', () => ({
  PluginActions: () => null,
  usePluginActions: () => [],
  useMessageActionTarget: () => ({ accountKind: 'personal', keywords: [] }),
  useRowActionTarget: (target: unknown) => target,
}));
vi.mock('@/components/tour/tour-provider', () => ({
  useTour: () => ({ activeTour: null, startTour: vi.fn(), endTour: vi.fn(), registerStep: vi.fn() }),
}));
vi.mock('@/components/plugins/plugin-slot', () => ({ PluginSlot: () => null }));
vi.mock('@/hooks/use-plugin-slot-offers', () => ({ usePluginSlotOffers: () => [] }));

class NoopResizeObserver {
  observe() {}
  unobserve() {}
  disconnect() {}
}
vi.stubGlobal('ResizeObserver', NoopResizeObserver);

const { EmailViewer } = await import('../email-viewer');

const mailboxes = [
  { id: 'inbox', name: 'Inbox', role: 'inbox', parentId: null, myRights: { mayAddItems: true } },
  { id: 'clients', name: 'Clients', role: null, parentId: null, myRights: { mayAddItems: true } },
] as unknown as Mailbox[];

const message = {
  id: 'm1', blobId: 'b1', threadId: 't1', mailboxIds: { inbox: true }, keywords: { $seen: true },
  from: [{ name: 'Dave', email: 'dave@example.net' }], to: [{ name: 'Alice', email: 'alice@example.org' }],
  subject: 'Hello', receivedAt: '2026-01-01T00:00:00Z', preview: 'Hello', hasAttachment: false, size: 100,
  textBody: [{ partId: '1', type: 'text/plain' }], htmlBody: [{ partId: '1', type: 'text/plain' }], attachments: [],
  bodyValues: { '1': { value: 'Plain body' } },
} as unknown as Email;

async function viewer(onOpenMoveDialog?: () => void) {
  const onMoveToMailbox = vi.fn();
  render(
    <EmailViewer email={message} isLoading={false} mailboxes={mailboxes} selectedMailbox="inbox"
      onMoveToMailbox={onMoveToMailbox} onOpenMoveDialog={onOpenMoveDialog} />,
  );
  await act(async () => { await new Promise((r) => setTimeout(r, 10)); });
  return { onMoveToMailbox };
}

function openMoveMenu() {
  const button = screen.getByRole('button', { name: 'move_to' });
  fireEvent.click(button);
  return screen.getByRole('menu', { name: 'move_to' });
}

beforeEach(() => {
  useSettingsStore.setState({ deleteAction: 'trash', permanentlyDeleteJunk: false });
});

describe('Move to… in the reader\'s Move menu', () => {
  it('is the last entry, named for screen readers, when the host offers the dialog', async () => {
    const onOpenMoveDialog = vi.fn();
    await viewer(onOpenMoveDialog);

    const menu = openMoveMenu();
    const items = within(menu).getAllByRole('menuitem');
    const entry = within(menu).getByRole('menuitem', { name: 'move_to_dialog' });
    expect(items.at(-1)).toBe(entry);
    expect(entry).toHaveAttribute('data-testid', 'reader-move-dialog');
  });

  it('opens the dialog and closes the menu, without moving anything itself', async () => {
    const onOpenMoveDialog = vi.fn();
    const { onMoveToMailbox } = await viewer(onOpenMoveDialog);

    const menu = openMoveMenu();
    fireEvent.click(within(menu).getByRole('menuitem', { name: 'move_to_dialog' }));

    expect(onOpenMoveDialog).toHaveBeenCalledTimes(1);
    expect(onMoveToMailbox).not.toHaveBeenCalled();
    expect(screen.queryByRole('menu', { name: 'move_to' })).toBeNull();
  });

  it('is reached from the keyboard: End goes to it in the open menu', async () => {
    await viewer(vi.fn());

    const menu = openMoveMenu();
    fireEvent.keyDown(document.activeElement ?? menu, { key: 'End' });

    expect(document.activeElement).toBe(within(menu).getByRole('menuitem', { name: 'move_to_dialog' }));
  });

  it('is not there when the host has no dialog to open', async () => {
    await viewer(undefined);

    const menu = openMoveMenu();
    expect(within(menu).queryByRole('menuitem', { name: 'move_to_dialog' })).toBeNull();
    expect(within(menu).getByTestId('move-to:clients')).toBeTruthy();
  });
});
