"use client";

import { useEffect } from "react";
import { Button } from "@/components/ui/button";
import { Text } from "@/components/ui/text";
import { useTranslations } from "next-intl";
import { useRouter } from "@/i18n/navigation";
import { Clock, RotateCcw } from "@/components/icons";
import { buildSettingsPath } from "@/lib/deep-links";
import { RECOVERY_SETTINGS_TAB } from "@/lib/recovery/archived-items";
import { useDeletedItemsRecovery } from "@/hooks/use-deleted-items-recovery";
import { usePolicyStore } from "@/stores/policy-store";
import { useRecoveryStore } from "@/stores/recovery-store";
import type { Mailbox } from "@/lib/jmap/types";

/**
 * A line in the Trash folder's header that leads to Settings > Recover
 * deleted items: only when the server offers it for this account and its
 * archive holds at least one message inside the admin's days window, so it
 * never leads to an empty page. Only in the account's own Trash: a shared or
 * group Trash has an archive of its own that the page doesn't show.
 *
 * `notice` is the retention line (components/email/retention-notice.tsx):
 * it takes the hint's place when the link shows, and shows alone when it
 * doesn't, so Trash never stacks two header lines.
 */
export function TrashRecoveryLink({ mailbox, notice }: { mailbox: Mailbox | undefined; notice?: string }) {
  const t = useTranslations("recover_deleted");
  const router = useRouter();
  const { available, client, key } = useDeletedItemsRecovery();
  const days = usePolicyStore((s) => s.getOrganisation().recovery.days);
  const recent = useRecoveryStore((s) => (key ? s.recent[key] : undefined));
  const checkRecent = useRecoveryStore((s) => s.checkRecent);
  const ownTrash = !!client && mailbox?.role === "trash" && !mailbox.isShared
    && (!mailbox.accountId || mailbox.accountId === client.getAccountId());

  useEffect(() => {
    if (!available || !ownTrash || !client || !key) return;
    void checkRecent(client, key, days);
  }, [available, ownTrash, client, key, days, checkRecent]);

  const showLink = available && ownTrash && !!recent?.has && recent.days === days;
  if (!showLink) {
    if (!notice) return null;
    return (
      <Text as="div" size="xs" tone="muted" className="flex items-center gap-2 border-b px-4 py-1.5" data-testid="retention-notice">
        <Clock className="xs-ic" data-size="xs" aria-hidden="true" />
        <span className="min-w-0">{notice}</span>
      </Text>
    );
  }
  return (
    <Text as="div" size="xs" tone="muted" className="flex items-center gap-2 border-b px-4 py-1.5" data-testid="trash-recovery-link">
      {notice ? (
        <span className="min-w-0" data-testid="retention-notice">{notice}</span>
      ) : (
        <span className="min-w-0">{t("trash_hint")}</span>
      )}
      <Button
        variant="link"
        size="sm"
        onClick={() => router.push(buildSettingsPath(RECOVERY_SETTINGS_TAB))}
        className="ms-auto min-h-11 shrink-0 sm:min-h-0"
        leadingIcon={<RotateCcw className="xs-ic" data-size="xs" aria-hidden="true" />}
      >
        {t("trash_link")}
      </Button>
    </Text>
  );
}
