/**
 * What an account keeps on this device. Three sources, in this order: the
 * organisation's policy, the user's choice, the platform's default. The policy
 * only ever lowers: nothing below it can raise a cap or turn back on what it
 * forbids. Keeping mail is opt-in.
 */

import { DEFAULT_SCOPE, NO_TOTAL_LIMIT, type StoreScope } from '@/lib/store/area';
import type { DevicePolicy } from '@/lib/device-policy';
import { useOfflineStore, type UserChoice } from './state';

const MB = 1024 * 1024;

/** The windows a user picks from. Null keeps everything. */
export const WINDOW_CHOICES: readonly (number | null)[] = [30, 90, 365, null];
/** The largest attachment a user may keep, in MB. */
export const ATTACHMENT_CAP_CHOICES: readonly number[] = [5, 25, 100, 500];
/** The totals for attachments and kept files a browser offers, in MB. */
export const BROWSER_TOTAL_CHOICES: readonly number[] = [1024, 2048];
/** A browser may evict what a site keeps: no more than this there, whatever was stored. */
const BROWSER_MAX_TOTAL_MB = 2048;

/** What the old offline mode kept, for those who had it on before the local store. */
export const LEGACY_CHOICE: UserChoice = { on: true, days: 30, attachments: true, maxAttachmentBytes: 5 * MB };

export interface PlatformDefault {
  scope: StoreScope;
}

export interface EffectiveScope {
  account: string;
  /** Whether the account keeps mail here at all. */
  enabled: boolean;
  scope: StoreScope;
  /** What the policy decides, for the settings page: these show "Set by your organisation". */
  locked: {
    offline: boolean;
    days: boolean;
    attachments: boolean;
    maxAttachment: boolean;
    maxTotal: boolean;
  };
}

export function platformDefault(): PlatformDefault {
  return { scope: DEFAULT_SCOPE };
}

/** Null means everything, so any cap is lower. */
function cappedDays(days: number | null, cap: number): number | null {
  if (!(cap > 0)) return days;
  return days === null ? cap : Math.min(days, cap);
}

function cappedBytes(bytes: number, capMb: number): number {
  return capMb > 0 ? Math.min(bytes, capMb * MB) : bytes;
}

/** The user's total, within what the platform allows. */
function chosenTotal(total: number | null | undefined, defaults: PlatformDefault): number {
  const bytes = total === undefined ? defaults.scope.maxTotalBytes : total ?? NO_TOTAL_LIMIT;
  return Math.min(bytes, BROWSER_MAX_TOTAL_MB * MB);
}

export function effectiveScope(
  account: string,
  userChoice: UserChoice | null | undefined,
  policy: Pick<DevicePolicy, 'noOffline' | 'offlineMaxDays' | 'noOfflineAttachments' | 'offlineMaxAttachmentMb' | 'offlineMaxTotalMb'>,
  defaults: PlatformDefault,
): EffectiveScope {
  const choice = userChoice ?? {};
  const days = choice.days !== undefined ? choice.days : defaults.scope.days;
  const maxAttachment = choice.maxAttachmentBytes ?? defaults.scope.maxAttachmentBytes;
  return {
    account,
    enabled: !policy.noOffline && (choice.on ?? false),
    scope: {
      days: cappedDays(days, policy.offlineMaxDays),
      attachments: !policy.noOfflineAttachments && (choice.attachments ?? defaults.scope.attachments),
      maxAttachmentBytes: cappedBytes(maxAttachment, policy.offlineMaxAttachmentMb),
      maxTotalBytes: cappedBytes(chosenTotal(choice.maxTotalBytes, defaults), policy.offlineMaxTotalMb),
      orgMaxFileBytes: policy.offlineMaxAttachmentMb > 0 ? policy.offlineMaxAttachmentMb * MB : null,
    },
    locked: {
      offline: policy.noOffline,
      days: policy.offlineMaxDays > 0,
      attachments: policy.noOfflineAttachments,
      maxAttachment: policy.offlineMaxAttachmentMb > 0,
      maxTotal: policy.offlineMaxTotalMb > 0,
    },
  };
}

/**
 * What the user chose for an account. The switch used to be the only thing
 * stored, so an account that has it on and no choice yet was turned on under
 * the old offline mode, and keeps the window it had.
 */
export function userChoiceFor(account: string): UserChoice | null {
  const { choices, enabled } = useOfflineStore.getState();
  const stored = choices[account];
  const on = enabled.includes(account);
  if (!stored) return on ? LEGACY_CHOICE : null;
  return on && stored.on === undefined ? { ...stored, on } : stored;
}

/** The windows on offer under a cap: the ones that fit, and the cap itself when it falls between them. */
export function windowOptions(capDays: number): (number | null)[] {
  if (!(capDays > 0)) return [...WINDOW_CHOICES];
  const fit = WINDOW_CHOICES.filter((days): days is number => days !== null && days < capDays);
  return [...fit, capDays];
}

/** The attachment sizes on offer under a cap, in MB. */
export function attachmentCapOptions(capMb: number): number[] {
  if (!(capMb > 0)) return [...ATTACHMENT_CAP_CHOICES];
  const fit = ATTACHMENT_CAP_CHOICES.filter((mb) => mb < capMb);
  return [...fit, capMb];
}

/** The totals on offer, in MB. A cap only takes away: it never raises the browser's. */
export function totalCapOptions(capMb: number): number[] {
  if (!(capMb > 0)) return [...BROWSER_TOTAL_CHOICES];
  const fit = BROWSER_TOTAL_CHOICES.filter((mb) => mb < capMb);
  return capMb <= BROWSER_MAX_TOTAL_MB ? [...fit, capMb] : fit;
}

export function maxAttachmentMb(scope: StoreScope): number {
  return Math.round(scope.maxAttachmentBytes / MB);
}

/** A message older than the organisation's cap isn't kept, opened or not. */
export function olderThanCap(receivedAt: unknown, capDays: number, now: number): boolean {
  if (!(capDays > 0) || typeof receivedAt !== 'string') return false;
  const at = Date.parse(receivedAt);
  return Number.isFinite(at) && at < now - capDays * 86_400_000;
}
