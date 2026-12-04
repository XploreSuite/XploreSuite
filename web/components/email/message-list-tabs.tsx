'use client';

// Native tab strip for plugin-registered message-list category tabs
// (Gmail-style Primary / Promotions / Social / Updates). Renders above the
// email list; the active tab's resolved JMAP filter is ANDed into the
// mailbox query by email-store.fetchEmails. Plugins only contribute tab
// DEFINITIONS (stores/message-list-tabs-store.ts) - no plugin iframe here.

import { useEffect, useLayoutEffect, useRef, type CSSProperties, type KeyboardEvent } from 'react';
import { useTranslations } from 'next-intl';
import { iconForName } from '@/components/icons';
import { useMessageListTabsStore } from '@/stores/message-list-tabs-store';
import { useEmailStore } from '@/stores/email-store';
import { useAuthStore } from '@/stores/auth-store';
import { isFilterEmpty } from '@/lib/jmap/search-utils';
import type { Email } from '@/lib/jmap/types';
import { cn } from '@/lib/utils';
import { Tabs, TabsCount, TabsList, TabsTrigger } from '@/components/ui/tabs';

/**
 * Whether an optimistic list update can move category-tab unread totals.
 * Scroll/load-more and star/tag toggles rebuild `emails` without changing
 * unread membership — those must not trigger a recount (one Email/query per tab).
 * An unread row that comes back (Undo after a delete) or arrives (new mail)
 * counts; unread rows on a page appended after the existing ones don't.
 */
export function listChangeMayAffectCategoryUnread(
  previous: Email[],
  next: Email[],
): boolean {
  if (previous === next) return false;
  const nextById = new Map(next.map((email) => [email.id, email]));
  for (const email of previous) {
    const updated = nextById.get(email.id);
    if (!updated) return true;
    if (!!email.keywords?.$seen !== !!updated.keywords?.$seen) return true;
  }
  const appended = previous.every((email, i) => next[i]?.id === email.id);
  if (appended) return false;
  const previousIds = new Set(previous.map((email) => email.id));
  return next.some((email) => !previousIds.has(email.id) && !email.keywords?.$seen);
}

/**
 * The DOM id of a category tab, which labels the panel while it is active.
 * `panelId` is the id of the element around the message list (useId in the
 * mail view, so two mounted mail views don't share ids).
 */
const categoryTabDomId = (panelId: string, tabId: string) => `${panelId}-tab-${tabId}`;

/** Whether the category strip is shown for the current view. */
export function useMessageListTabsVisible(): boolean {
  const tabs = useMessageListTabsStore((s) => s.tabs);
  const mailboxRoles = useMessageListTabsStore((s) => s.mailboxRoles);
  const selectedMailbox = useEmailStore((s) => s.selectedMailbox);
  const mailboxes = useEmailStore((s) => s.mailboxes);
  const selectedKeyword = useEmailStore((s) => s.selectedKeyword);
  const searchQuery = useEmailStore((s) => s.searchQuery);
  const filtersEmpty = useEmailStore((s) => isFilterEmpty(s.searchFilters));
  const isUnifiedView = useEmailStore((s) => s.isUnifiedView);
  const role = mailboxes.find((mb) => mb.id === selectedMailbox)?.role?.toLowerCase() ?? null;
  // Tabs only make sense on a plain mailbox view: tag views, searches and
  // unified fan-outs bypass the category filter in fetchEmails, so the strip
  // must disappear rather than lie about what's being shown.
  return (
    tabs.length > 0 &&
    !!role &&
    mailboxRoles.includes(role) &&
    !selectedKeyword &&
    !searchQuery &&
    filtersEmpty &&
    !isUnifiedView
  );
}

/**
 * Props for the element around the message list: a tab panel labelled by
 * the active category while the strip is shown, a plain box otherwise. The
 * element stays the same either way, so the list never remounts.
 */
export function useMessageListPanelProps(panelId: string): { id: string; role?: 'tabpanel'; 'aria-labelledby'?: string } {
  const visible = useMessageListTabsVisible();
  const activeTabId = useMessageListTabsStore((s) => s.activeTabId);
  if (!visible || !activeTabId) return { id: panelId };
  return { id: panelId, role: 'tabpanel', 'aria-labelledby': categoryTabDomId(panelId, activeTabId) };
}

export function MessageListTabs({ panelId }: { panelId: string }) {
  const t = useTranslations('email_list');
  const tShell = useTranslations('shell');
  const tabs = useMessageListTabsStore((s) => s.tabs);
  const activeTabId = useMessageListTabsStore((s) => s.activeTabId);
  const tabCounts = useMessageListTabsStore((s) => s.tabCounts);

  const selectedMailbox = useEmailStore((s) => s.selectedMailbox);
  const mailboxes = useEmailStore((s) => s.mailboxes);
  const client = useAuthStore((s) => s.client);

  const mailbox = mailboxes.find((mb) => mb.id === selectedMailbox);
  const visible = useMessageListTabsVisible();

  // Unread chips are Email/query totals (notKeyword $seen ∧ tab filter). The
  // strip used to refresh only when this effect's deps changed, so delete /
  // archive / mark-read left badges stale until a remount or folder switch.
  // Debounce a recount when the list drops a row or flips $seen — not on
  // every new `emails` array (scroll pages, star toggles, …).
  useEffect(() => {
    if (!visible || !client || !mailbox) return;
    const jmapMailboxId = mailbox.originalId || mailbox.id;
    const accountId = mailbox.isShared ? mailbox.accountId : undefined;
    const refresh = () => {
      void useMessageListTabsStore.getState().refreshCounts(client, jmapMailboxId, accountId);
    };
    refresh();
    let timer: ReturnType<typeof setTimeout> | null = null;
    const schedule = () => {
      if (timer) clearTimeout(timer);
      timer = setTimeout(refresh, 200);
    };
    const unsub = useEmailStore.subscribe((state, prev) => {
      if (listChangeMayAffectCategoryUnread(prev.emails, state.emails)) schedule();
    });
    return () => {
      if (timer) clearTimeout(timer);
      unsub();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible, client, selectedMailbox, tabs]);

  // A plugin registering (or clearing) tabs after the list was fetched leaves
  // the visible list out of sync with the strip's active-tab filter - refetch
  // exactly when the merged tab set changes, never on ordinary view switches
  // (those already refetch through their own flows).
  const prevTabsRef = useRef(tabs);
  useEffect(() => {
    if (prevTabsRef.current === tabs) return;
    prevTabsRef.current = tabs;
    if (client) void useEmailStore.getState().fetchEmails(client);
  }, [tabs, client]);

  // The list this strip filters is the panel of the active tab. The library's
  // TabsTrigger drops aria-controls when no TabsContent of its own is mounted
  // (navigation tabs), and the panel here is the list's own box elsewhere in the
  // mail view: point the active tab at it after each render.
  // TODO(ui-library): drop once tabs.tsx keeps an aria-controls passed in.
  const stripRef = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const strip = stripRef.current;
    if (!strip) return;
    for (const tab of Array.from(strip.querySelectorAll<HTMLElement>('[role="tab"]'))) {
      if (tab.getAttribute('aria-selected') === 'true') tab.setAttribute('aria-controls', panelId);
      else tab.removeAttribute('aria-controls');
    }
  });

  if (!visible) return null;
  // One tab stop: the active tab, or the first while none is.
  const tabStopId = tabs.some((tab) => tab.id === activeTabId) ? activeTabId : tabs[0]?.id;

  const handleSelect = (tabId: string) => {
    // Read from the store: a press can open a tab on mousedown and click again.
    if (tabId === useMessageListTabsStore.getState().activeTabId) return;
    useMessageListTabsStore.getState().setActiveTab(tabId, selectedMailbox);
    // The other tab lists other mail; ticks here would act on rows out of sight.
    useEmailStore.getState().clearSelection();
    if (client) void useEmailStore.getState().fetchEmails(client);
  };

  // Arrow keys, Home and End move between the tabs; Enter or Space opens
  // one (manual activation, since each switch fetches the list again).
  const handleKeyDown = (e: KeyboardEvent<HTMLButtonElement>) => {
    const list = e.currentTarget.closest<HTMLElement>('[role="tablist"]');
    if (!list) return;
    const buttons = Array.from(list.querySelectorAll<HTMLButtonElement>('[role="tab"]'));
    const current = buttons.indexOf(document.activeElement as HTMLButtonElement);
    if (current === -1) return;
    const rtl = getComputedStyle(list).direction === 'rtl';
    let next = -1;
    if (e.key === (rtl ? 'ArrowLeft' : 'ArrowRight')) next = (current + 1) % buttons.length;
    else if (e.key === (rtl ? 'ArrowRight' : 'ArrowLeft')) next = (current - 1 + buttons.length) % buttons.length;
    else if (e.key === 'Home') next = 0;
    else if (e.key === 'End') next = buttons.length - 1;
    if (next === -1) return;
    e.preventDefault();
    e.stopPropagation();
    buttons[next].focus();
  };

  // The library's Tabs, with the panel outside it (the message list) and manual
  // activation: arrows only move the focus (our handler, synchronous, before
  // Radix's), a click, Enter or Space opens a tab and fetches its list.
  return (
    <Tabs
      value={activeTabId ?? ''}
      onValueChange={handleSelect}
      activationMode="manual"
      className="shrink-0"
    >
      <TabsList
        ref={stripRef}
        size="sm"
        overflow="scroll"
        aria-label={t('category_tabs')}
        className="px-2"
      >
        {tabs.map((tab) => {
          const Icon = tab.icon
            ? iconForName(tab.icon)
            : undefined;
          const unread = tabCounts[tab.id] ?? 0;
          const isActive = tab.id === activeTabId;
          // A plugin's tab colour is data: the bar and the icon take it through the library's variables.
          const tint = isActive && tab.color
            ? ({ '--xs-ui-tab-bar-c': tab.color, '--xs-tint': tab.color } as CSSProperties)
            : undefined;
          return (
            <TabsTrigger
              key={tab.id}
              value={tab.id}
              id={categoryTabDomId(panelId, tab.id)}
              tabIndex={tab.id === tabStopId ? 0 : -1}
              onClick={() => handleSelect(tab.id)}
              onKeyDown={handleKeyDown}
              style={tint}
            >
              {Icon && (
                <Icon
                  className={cn('xs-ic', !isActive && 'opacity-70')}
                  data-tint={tint ? '' : undefined}
                  aria-hidden="true"
                />
              )}
              <span>{tab.label}</span>
              {tab.showUnreadBadge !== false && unread > 0 && (
                <TabsCount title={tShell('folder_unread', { count: unread })}>
                  {unread > 99 ? '99+' : unread}
                </TabsCount>
              )}
            </TabsTrigger>
          );
        })}
      </TabsList>
    </Tabs>
  );
}
