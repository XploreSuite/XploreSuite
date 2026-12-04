"use client";

import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { Banner } from "@/components/ui/banner";
import { closeFirstStartNotice, useCurrentFirstStartNotice } from "@/lib/first-start-notices";
import { useConnectionState } from "@/hooks/use-connection-state";
import { useWelcomeBannerDue } from "@/components/ui/welcome-banner";

/**
 * The first-start notice that's waiting, as a bar above the message list (see
 * lib/first-start-notices). In the page's flow, it covers nothing. It waits while the
 * welcome tips are due, wherever they show (above the list or in the reading pane),
 * so the first start has one greeting at a time. `hidden` while something else greets
 * the user there. Offline, the offline bar above says what matters then, so the
 * notice waits too.
 *
 * One line: a longer text is cut, and shows whole on hover.
 */
export function FirstStartNoticeBar({ hidden = false }: { hidden?: boolean }) {
  const tCommon = useTranslations("common");
  const notice = useCurrentFirstStartNotice();
  const { offline } = useConnectionState();
  const welcomeDue = useWelcomeBannerDue();
  if (!notice || hidden || offline || welcomeDue) return null;
  return (
    <Banner
      role="status"
      data-first-start-notice={notice.id}
      variant="info"
      layout="bar"
      textClassName="truncate"
      textTitle={notice.text}
      onDismiss={() => closeFirstStartNotice(notice.id)}
      dismissLabel={tCommon("close")}
      actions={
        notice.action && (
          <Button
            variant="secondary"
            size="sm"
            onClick={() => {
              const action = notice.action!;
              closeFirstStartNotice(notice.id);
              action.onClick();
            }}
          >
            {notice.action.label}
          </Button>
        )
      }
    >
      {notice.text}
    </Banner>
  );
}
