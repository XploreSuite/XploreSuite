"use client";
// SPDX-License-Identifier: AGPL-3.0-only
//
// XploreSuite: Settings is one page for the whole suite, opened from any app (mail, calendar,
// contacts, files, a document, the admin console). Its Back button returns to the app it was
// opened from instead of always to Mail:
//   - opened inside the web app (a client-side navigation from the rail or the palette): the
//     browser's previous entry is that app, so Back is history.back();
//   - opened by a full page load (the shared bar's app grid or account menu in the console or the
//     office editor, a bookmark): the same-origin page it came from (document.referrer), unless
//     that was Settings itself;
//   - nothing to go back to (a typed address, a new tab): the suite's start, Mail.
import { useCallback, useState } from "react";
import { useTranslations } from "next-intl";
import { useRouter } from "@/i18n/navigation";

export type SettingsReturn =
  | { kind: "history" }
  | { kind: "url"; href: string }
  | { kind: "home" };

const isSettingsPath = (path: string) => /\/settings(?:\/|$)/.test(path);

/** Where Back goes, from what the browser knows about how this page was reached. Pure for tests. */
export function settingsReturnTarget(env: {
  /** The URL this document was loaded at (performance navigation entry), or null when unknown. */
  documentUrl: string | null;
  /** document.referrer ('' when none). */
  referrer: string;
  /** location.origin. */
  origin: string;
  /** window.history.length. */
  historyLength: number;
}): SettingsReturn {
  let loadedIntoSettings = true;
  if (env.documentUrl) {
    try {
      loadedIntoSettings = isSettingsPath(new URL(env.documentUrl, env.origin).pathname);
    } catch {
      loadedIntoSettings = true;
    }
  }
  // The document started in another app and moved to Settings inside the web app.
  if (!loadedIntoSettings && env.historyLength > 1) return { kind: "history" };
  if (env.referrer) {
    try {
      const from = new URL(env.referrer);
      if (from.origin === env.origin && !isSettingsPath(from.pathname)) {
        return { kind: "url", href: from.pathname + from.search + from.hash };
      }
    } catch {
      // not a URL: no way back but home
    }
  }
  return { kind: "home" };
}

function readTarget(): SettingsReturn {
  if (typeof window === "undefined") return { kind: "home" };
  let documentUrl: string | null = null;
  try {
    const entry = performance.getEntriesByType("navigation")[0] as PerformanceNavigationTiming | undefined;
    documentUrl = entry?.name ?? null;
  } catch {
    documentUrl = null;
  }
  return settingsReturnTarget({
    documentUrl,
    referrer: document.referrer,
    origin: window.location.origin,
    historyLength: window.history.length,
  });
}

export function useSettingsReturn(): { label: string; target: SettingsReturn; go: () => void } {
  const t = useTranslations("xs_settings");
  const router = useRouter();
  const [target] = useState(readTarget);
  const go = useCallback(() => {
    if (target.kind === "history") window.history.back();
    else if (target.kind === "url") window.location.assign(target.href);
    else router.push("/");
  }, [router, target]);
  return { label: t("back"), target, go };
}
