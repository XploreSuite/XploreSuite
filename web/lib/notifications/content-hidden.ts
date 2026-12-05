/**
 * Whether sender, subject or event title may show outside the app (a system notification).
 * Not while the app is locked, nor when the organisation says so for that login
 * (pushWithoutContent, the rule the push preview route follows).
 */

import { isAppLockedNow } from '@/lib/app-lock/state';
import { devicesForAccount } from '@/lib/device-policy';
import { usePolicyStore } from '@/stores/policy-store';

/** Not knowing yet counts as hidden. */
export function contentHiddenFor(accountEntryId: string | null | undefined): boolean {
  if (isAppLockedNow()) return true;
  // Unknown counts as on, as on the server's route.
  if (!accountEntryId || !usePolicyStore.getState().loaded) return true;
  try {
    return devicesForAccount(accountEntryId).pushWithoutContent;
  } catch {
    return true;
  }
}
