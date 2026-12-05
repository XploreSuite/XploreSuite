import React from 'react';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Email, Mailbox } from '@/lib/jmap/types';
import { useAuthStore } from '@/stores/auth-store';
import { useEmailStore } from '@/stores/email-store';
import { useSettingsStore } from '@/stores/settings-store';
import { usePluginStore } from '@/stores/plugin-store';
import { useThemeStore } from '@/stores/theme-store';
import { DEFAULT_SEARCH_FILTERS } from '@/lib/jmap/search-utils';

// The default layout's mail search moves into the suite top bar's slot on a
// desktop or tablet (the mock); the list header then shows the folder's name,
// its unread count, the filter toggle and the folder's menu, with select-all
// leading it. Without a slot (a phone) the search stays in the list header.

const slot = vi.hoisted(() => ({ el: null as HTMLElement | null }));
vi.mock('@/lib/xploresuite/top-bar-search-slot', () => ({ useTopBarSearchSlot: () => slot.el }));
vi.mock('@/components/layout/mv-top-bar', () => ({ MvTopBar: () => <div data-testid="mv-top-bar" /> }));
vi.mock('@/components/search/search-box', () => ({
  SearchBox: ({ value, onSubmit, trailing }: { value: string; onSubmit: (q: string) => void; trailing?: React.ReactNode }) => (
    <form onSubmit={(e) => { e.preventDefault(); onSubmit((e.currentTarget.elements.namedItem('q') as HTMLInputElement).value); }}>
      <input name="q" aria-label="search mail" data-search-input defaultValue={value} />
      {trailing}
    </form>
  ),
}));
vi.mock('@/components/search/search-filter-panel', () => ({ SearchFilterPanel: () => <div>filter panel</div> }));
vi.mock('@/components/email/email-viewer', () => ({ EmailViewer: () => <div>message viewer</div> }));
vi.mock('@/components/email/email-composer', () => ({ EmailComposer: () => null }));
vi.mock('@/components/layout/sidebar', () => ({ Sidebar: () => null }));
vi.mock('@/components/layout/navigation-rail', () => ({ NavigationRail: () => null }));
vi.mock('@/components/layout/calendar-event-notification-toaster', () => ({ CalendarEventNotificationToaster: () => null }));
vi.mock('@/components/layout/share-notification-toaster', () => ({ ShareNotificationToaster: () => null }));
vi.mock('@/components/layout/mobile-header', () => ({ MobileHeader: () => null }));
vi.mock('@/components/layout/mv-side-panel', () => ({ MvSidePanel: () => null }));
vi.mock('@/components/email/message-list-tabs', () => ({ useMessageListPanelProps: (id: string) => ({ id }), MessageListTabs: () => null }));
vi.mock('@/components/tour/tour-provider', () => ({ useTour: () => ({ activeTour: null, registerStep: vi.fn() }) }));
vi.mock('@/components/plugins/plugin-slot', () => ({ PluginSlot: () => null }));
vi.mock('@/hooks/use-plugin-slot-offers', () => ({ usePluginSlotOffers: () => [] }));
vi.mock('@/hooks/use-config', () => ({ useConfig: () => ({ appName: 'Mail' }) }));
vi.mock('@/hooks/use-identity-sync', () => ({ useIdentitySync: () => {} }));
vi.mock('@/hooks/use-pro-multi-account-identities', () => ({ useProMultiAccountIdentities: () => [] }));
vi.mock('@/hooks/use-pro-multi-account-mailboxes', () => ({ useProMultiAccountMailboxes: () => {} }));
vi.mock('@/hooks/use-wopi-status', () => ({ useWopiStatus: () => null, canWopiOpen: () => false }));
vi.mock('@/hooks/use-browser-navigation', () => ({ useBrowserNavigation: () => {} }));
vi.mock('@/hooks/use-media-query', () => ({
  useDeviceDetection: () => ({ isMobile: false, isTablet: false, isDesktop: true }),
  useMediaQuery: () => false,
  useIsDesktop: () => true,
}));
vi.mock('@/lib/push-bindings', () => ({ reconcilePushBindings: () => {}, releasePushBindings: () => {} }));
vi.mock('@/components/email/email-list', () => ({ EmailList: () => <div>message list</div> }));

const { MailApp } = await import('../mail-app');

const inbox = { id: 'inbox', name: 'Inbox', role: 'inbox', totalEmails: 2, unreadEmails: 12 } as Mailbox;
const row = (id: string) => ({
  id, threadId: `t-${id}`, subject: id, receivedAt: '2026-10-31T10:00:00Z', keywords: { $seen: true }, mailboxIds: { inbox: true },
}) as unknown as Email;

let searchEmails: ReturnType<typeof vi.fn>;
let advancedSearch: ReturnType<typeof vi.fn>;

beforeEach(() => {
  vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('Unexpected network request')));
  vi.stubGlobal('ResizeObserver', class { observe() {} unobserve() {} disconnect() {} });
  usePluginStore.setState({ initializePlugins: vi.fn().mockResolvedValue(undefined) });
  useThemeStore.setState({ syncServerThemes: vi.fn().mockResolvedValue(undefined) });
  const client = {
    getAccountId: () => 'acc', getUsername: () => 'a@example.org',
    getSieveAccountId: () => null, hasDelayedSend: () => false, getSession: () => null,
    getThread: vi.fn(async (threadId: string) => ({ id: threadId, emailIds: [threadId.slice(2)] })),
    getEmail: vi.fn(async (id: string) => ({ ...row(id), bodyValues: {} })),
    markAsRead: vi.fn().mockResolvedValue(undefined),
  };
  useAuthStore.setState({
    isAuthenticated: true, isLoading: false, client: client as never, activeAccountId: 'login-a', identities: [],
    getClientForAccount: () => client as never,
    getAllConnectedClients: () => new Map([['login-a', client]]) as never,
  });
  useSettingsStore.setState({ enableUnifiedMailbox: false, interfaceLayout: 'default', mailLayout: 'focus' } as never);
  searchEmails = vi.fn().mockResolvedValue(undefined);
  advancedSearch = vi.fn().mockResolvedValue(undefined);
  const emails = [row('m1'), row('m2')];
  useEmailStore.setState({
    emails, selectedEmail: null, selectedMailbox: 'inbox', selectedKeyword: null, mailboxes: [inbox],
    viewingAccountId: null, accountMailboxes: {}, isUnifiedView: false, unifiedRole: null,
    isScheduledView: false, isLoadingEmail: false, isLoading: false, searchQuery: '',
    searchFilters: { ...DEFAULT_SEARCH_FILTERS }, searchMailboxId: '', isAdvancedSearchOpen: false,
    selectedEmailKeys: new Set(), unreadSection: null,
    fetchMailboxes: vi.fn().mockResolvedValue(undefined), fetchEmails: vi.fn().mockResolvedValue(undefined),
    fetchQuota: vi.fn().mockResolvedValue(undefined), fetchTagCounts: vi.fn().mockResolvedValue(undefined),
    refreshScheduledMetadata: vi.fn().mockResolvedValue(undefined),
    fetchEmailContent: vi.fn().mockResolvedValue(undefined),
    searchEmails, advancedSearch,
  } as never);
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  slot.el?.remove();
  slot.el = null;
});

function withSlot() {
  const el = document.createElement('div');
  el.setAttribute('data-xs-top-search-slot', '');
  document.body.appendChild(el);
  slot.el = el;
  return el;
}

const listHeader = () => document.querySelector<HTMLElement>('[data-mail-list-header]');


describe('the mail search in the top bar', () => {
  it('portals the search into the slot and gives the list the folder header', async () => {
    const bar = withSlot();
    render(<MailApp />);
    await screen.findByText('message list');
    const field = within(bar).getByLabelText('search mail');
    expect(field).toHaveAttribute('data-search-input');
    expect(bar.querySelector('[data-mail-filter-anchor]')).not.toBeNull();
    const header = listHeader()!;
    expect(header).not.toBeNull();
    expect(within(header).getByRole('heading', { level: 2 })).toHaveTextContent(/inbox/i);
    expect(header.querySelector('.xs-count')).toHaveTextContent('12');
    // Select-all and the folder's menu stay reachable in the header; the search is not there.
    expect(within(header).getByRole('button', { name: 'email_list.batch_actions.select_all' })).toBeInTheDocument();
    expect(within(header).getByRole('button', { name: 'advanced_search.toggle_filters' })).toBeInTheDocument();
    expect(within(header).queryByLabelText('search mail')).toBeNull();
    expect(screen.getAllByLabelText('search mail')).toHaveLength(1);
  });

  it('runs a search typed in the bar', async () => {
    const bar = withSlot();
    render(<MailApp />);
    const field = await within(bar).findByLabelText('search mail');
    fireEvent.change(field, { target: { value: 'invoice' } });
    fireEvent.submit(field.closest('form')!);
    await waitFor(() => expect(searchEmails).toHaveBeenCalledWith(expect.anything(), 'invoice'));
  });

  it('opens the filter panel from the bar, dropping from the field', async () => {
    const bar = withSlot();
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue({ left: 300, right: 900, top: 40, bottom: 80, width: 600, height: 40, x: 300, y: 40, toJSON: () => ({}) } as DOMRect);
    render(<MailApp />);
    await within(bar).findByLabelText('search mail');
    fireEvent.click(within(bar).getByRole('button', { name: 'advanced_search.toggle_filters' }));
    await waitFor(() => expect(useEmailStore.getState().isAdvancedSearchOpen).toBe(true));
    const panel = await waitFor(() => {
      const el = document.querySelector('[data-mv-filter-panel]');
      expect(el).not.toBeNull();
      return el!;
    });
    expect(panel).toHaveTextContent('filter panel');
    expect(listHeader()!.contains(panel)).toBe(false);
  });

  it('focuses the bar search with /', async () => {
    const bar = withSlot();
    render(<MailApp />);
    const field = await within(bar).findByLabelText('search mail');
    act(() => { fireEvent.keyDown(window, { key: '/' }); });
    await waitFor(() => expect(document.activeElement).toBe(field));
  });

  it('keeps the search in the list header without a slot (a phone)', async () => {
    render(<MailApp />);
    await screen.findByText('message list');
    expect(listHeader()).toBeNull();
    const field = screen.getByLabelText('search mail');
    expect(field.closest('[data-xs-top-search-slot]')).toBeNull();
    expect(screen.getByRole('button', { name: 'email_list.batch_actions.select_all' })).toBeInTheDocument();
  });

  it("leaves Mountain View's own top bar search alone", async () => {
    useSettingsStore.setState({ interfaceLayout: 'mountain-view' } as never);
    const bar = withSlot();
    render(<MailApp />);
    await screen.findByTestId('mv-top-bar');
    expect(bar.childElementCount).toBe(0);
  });
});
