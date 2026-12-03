// SPDX-FileCopyrightText: 2026 XploreSuite contributors
// SPDX-License-Identifier: AGPL-3.0-only
"use client";

/**
 * XploreSuite direct Web Push in Settings > Notifications (components/settings/
 * notification-settings.tsx): instead of the relay chooser, "Notifications are sent by your
 * mail server", and the per-login "Show sender and subject in notifications" switch. Off, the
 * mail server is no longer even asked for sender and subject (lib/xploresuite/direct-push.ts).
 */

import { useState } from "react";
import { SettingItem, ToggleSwitch } from "@/components/settings/settings-section";
import { XCircle } from "@/components/icons";
import { useDevicePolicy } from "@/hooks/use-device-policy";
import type { IJMAPClient } from "@/lib/jmap/client-interface";
import { useAuthStore } from "@/stores/auth-store";
import { useSettingsStore } from "@/stores/settings-store";
import { webPushErrorKey } from "@/lib/web-push-errors";
import {
  directPushApplies,
  directPushPreviewsWanted,
  enableDirectPush,
  setDirectPushPreviewsWanted,
} from "@/lib/xploresuite/direct-push";
import { directPushText, type DirectPushText } from "@/lib/xploresuite/direct-push-text";

function pageLocale(): string {
  return typeof document !== "undefined" ? document.documentElement.lang : "en";
}

/** Whether Settings shows direct mode for this login, and its words. */
export function useXsDirectPush(client: IJMAPClient | null | undefined, relayBaseUrl: string): { direct: boolean; text: DirectPushText } {
  return { direct: directPushApplies(client, relayBaseUrl), text: directPushText(pageLocale()) };
}

export function XsDirectPushRows({
  client,
  pushEnabled,
  errorText,
  onChanged,
}: {
  client: IJMAPClient | null;
  /** Push is on for this login in this browser: a change applies to the server at once. */
  pushEnabled: boolean;
  /** Readable text for a failed step (Settings' own push.error_* words). */
  errorText: (key: string) => string;
  onChanged?: () => void;
}) {
  const text = directPushText(pageLocale());
  const username = useAuthStore((state) => state.username);
  const lockedByPolicy = useDevicePolicy().pushWithoutContent === true;
  let accountId = "";
  try {
    accountId = client?.getAccountId() ?? "";
  } catch {
    accountId = "";
  }
  const [wanted, setWanted] = useState(() => (accountId ? directPushPreviewsWanted(accountId) : true));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const changePreviews = async (on: boolean) => {
    if (!accountId || !client) return;
    setDirectPushPreviewsWanted(accountId, on);
    setWanted(on);
    setError(null);
    if (!pushEnabled) return;
    setBusy(true);
    try {
      const settings = useSettingsStore.getState();
      await enableDirectPush({
        client,
        accountLabel: username ?? undefined,
        inboxOnly: settings.pushNotifyInboxOnly,
        mutes: settings.notificationMutes,
      });
      onChanged?.();
    } catch (err) {
      // The server keeps the old choice: say so, and show the switch as it really is.
      setDirectPushPreviewsWanted(accountId, !on);
      setWanted(!on);
      const key = webPushErrorKey(err);
      setError(key ? errorText(key) : err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <SettingItem label={text.deliveredBy} description={text.deliveredByDescription}>
        {null}
      </SettingItem>
      <SettingItem
        label={text.previewsLabel}
        description={lockedByPolicy ? text.previewsLocked : text.previewsDescription}
        locked={lockedByPolicy}
      >
        <ToggleSwitch
          checked={wanted && !lockedByPolicy}
          onChange={(checked) => void changePreviews(checked)}
          disabled={busy || lockedByPolicy || !client}
          testId="xs-push-previews"
        />
      </SettingItem>
      {error && (
        <p role="alert" className="flex items-start gap-1.5 text-xs text-destructive">
          <XCircle className="w-3.5 h-3.5 mt-px shrink-0" />
          {error}
        </p>
      )}
    </>
  );
}
