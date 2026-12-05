/**
 * What a reminder says and what its buttons do, for the in-app toast, the missed reminders
 * dialog and the browser's system notification.
 */

import { announceAcknowledged } from '@/lib/calendar-reminders/channel';
import { joinLinkFrom } from '@/lib/event-links';
import { openExternalLink } from '@/lib/plugin-hook-result';
import { getStore } from '@/lib/store/client/api';
import type { ReminderAlert } from '@/lib/store/reminders/ledger';

/** How many titles a summary names. */
const SUMMARY_TITLES = 3;

export interface ReminderLabels {
  /** Says nothing about the event. */
  generic: string;
  /** "In 10 min · Personal". */
  when: (alert: ReminderAlert) => string;
  untitled: string;
  missedTitle: (count: number) => string;
  missedMore: (count: number) => string;
}

export interface JoinLabels {
  join: string;
  /** Join a link to no service this app knows: says where it goes. */
  joinHost: (host: string) => string;
}

export function joinLabel(alert: Pick<ReminderAlert, 'joinHost'>, labels: JoinLabels): string {
  return alert.joinHost ? labels.joinHost(alert.joinHost) : labels.join;
}

/** The first few titles of a summary, for a place too small for all of them. */
export function missedBody(alerts: readonly ReminderAlert[], labels: Pick<ReminderLabels, 'untitled' | 'missedMore'>): string {
  const named = alerts.slice(0, SUMMARY_TITLES).map((alert) => alert.title || labels.untitled).join(', ');
  const more = alerts.length - SUMMARY_TITLES;
  return more > 0 ? `${named}, ${labels.missedMore(more)}` : named;
}

/**
 * Opens a meeting the way every link in the app opens, past any link check a plugin has.
 * Resolves true when it opened. Only web links get this far, whatever the store holds.
 */
export async function joinMeeting(url: string): Promise<boolean> {
  const link = joinLinkFrom(url);
  if (!link) return false;
  return openExternalLink({ href: link.url });
}

export function dismissReminders(account: string, keys: string[]): void {
  announceAcknowledged(keys);
  void getStore().area(account, 'reminders.dismiss', { keys }).catch(() => {});
}
