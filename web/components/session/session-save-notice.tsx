"use client";

import { useTranslations } from "next-intl";
import { Banner } from "@/components/ui/banner";
import { Button } from "@/components/ui/button";
import { useSessionSaveStore } from "@/stores/session-save-store";
import { retryLiteSessionSave } from "@/stores/auth-store";
import { retryLiteTokenLoad } from "@/lib/auth/lite-tokens";

/**
 * Saving the sign-in in this browser is slow or failed, or a page load is
 * still waiting for the stored sign-in (stores/session-save-store.ts): a bar
 * with Try again. While it is slow the save goes on and the notice goes
 * as soon as it lands; after a failure the session lasts while this page is
 * open, and Try again stores it once more. Nothing here signs anyone out.
 */
export function SessionSaveNotice() {
  const t = useTranslations("login.session_save");
  const saveState = useSessionSaveStore((s) => s.state);
  const loadSlow = useSessionSaveStore((s) => s.loadSlow);
  // A failed save matters most (the session ends with this page), then a slow one, then a slow load.
  const state = saveState === "failed" || saveState === "slow" ? saveState : loadSlow ? "loading" : null;
  if (!state) return null;
  const failed = state === "failed";
  const title = failed ? t("failed_title") : state === "slow" ? t("slow_title") : t("loading_title");
  const text = failed ? t("failed_text") : state === "slow" ? t("slow_text") : t("loading_text");
  return (
    <Banner
      role={failed ? "alert" : "status"}
      variant={failed ? "danger" : "warning"}
      layout="bar"
      title={title}
      data-testid="xs-session-save-notice"
      data-state={state}
      actions={
        <Button variant="secondary" size="sm" onClick={state === "loading" ? retryLiteTokenLoad : retryLiteSessionSave}>
          {t("try_again")}
        </Button>
      }
    >
      {text}
    </Banner>
  );
}
