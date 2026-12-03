// SPDX-FileCopyrightText: 2026 XploreSuite contributors
// SPDX-License-Identifier: AGPL-3.0-only
"use client";

/**
 * XploreSuite direct Web Push (lib/xploresuite/direct-push.ts): keeps what the service worker
 * applies on its own in step with the page - whether this login's mail notifies at all
 * ("Email notifications", do not disturb), with a sound, and in which language - and lends the
 * core module the organisation's "Push without sender and subject" device policy, which needs
 * the stores. Used by components/push-notification-prompt.tsx, which every signed-in page has.
 */

import { useEffect } from "react";
import { useAuthStore } from "@/stores/auth-store";
import { useSettingsStore } from "@/stores/settings-store";
import { setDirectPushContentPolicy, syncDirectPushWorkerAccount } from "@/lib/xploresuite/direct-push";

// At load, before any page effect enables or re-syncs push. Loaded on demand so the core
// module (and lib/web-push.ts with it) stays free of the stores.
setDirectPushContentPolicy(async (client) => {
  const { devicesForAccount } = await import("@/lib/device-policy");
  return devicesForAccount({ client }).pushWithoutContent === true;
});

export function useDirectPushSync(): void {
  const client = useAuthStore((state) => state.client);
  const enabled = useSettingsStore((state) => state.emailNotificationsEnabled);
  const sound = useSettingsStore((state) => state.emailNotificationSound);
  const doNotDisturb = useSettingsStore((state) => state.doNotDisturb);

  useEffect(() => {
    let accountId = "";
    try {
      accountId = client?.getAccountId?.() ?? "";
    } catch {
      accountId = "";
    }
    if (!accountId) return;
    const notify = enabled !== false && doNotDisturb !== true;
    const locale = typeof document !== "undefined" ? document.documentElement.lang : undefined;
    void syncDirectPushWorkerAccount(accountId, { notify, sound: notify && sound !== false, locale }).catch(() => undefined);
  }, [client, enabled, sound, doNotDisturb]);
}
