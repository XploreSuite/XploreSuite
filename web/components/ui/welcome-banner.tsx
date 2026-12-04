"use client";

import { useState, useEffect, useCallback } from "react";
import { useLocale, useTranslations } from "next-intl";
import { Lightbulb, Settings, PlayCircle } from "@/components/icons";
import { Button } from "@/components/ui/button";
import { Banner } from "@/components/ui/banner";
import { useRouter } from "@/i18n/navigation";
import { useTour } from "@/components/tour/tour-provider";
import { useSettingsStore } from "@/stores/settings-store";
import { usePolicyStore } from "@/stores/policy-store";
import { useDeviceDetection } from "@/hooks/use-media-query";
import { isDesktopApp } from "@/lib/desktop/bridge";
import { formatShortcutCombo } from "@/lib/shortcut-keys";

import { ONBOARDING_KEY } from "@/lib/welcome-tips";

/** Whether the welcome tips are due on this device. Read after mount: localStorage. */
export function useWelcomeBannerDue(): boolean {
  const onboardingCompleted = useSettingsStore((s) => s.onboardingCompleted);
  const showOnboardingOnNewDevices = useSettingsStore((s) => s.showOnboardingOnNewDevices);
  const [due, setDue] = useState(false);
  useEffect(() => {
    setDue(welcomeTipsDue(onboardingCompleted, showOnboardingOnNewDevices, seenOnThisDevice()));
  }, [onboardingCompleted, showOnboardingOnNewDevices]);
  return due;
}

function seenOnThisDevice(): boolean {
  try {
    return localStorage.getItem(ONBOARDING_KEY) === "true";
  } catch {
    return false;
  }
}

/**
 * The tips show once per device. Settings are kept per account, so an
 * account added later starts with `onboardingCompleted` false; the device's
 * own flag keeps the tips from coming back for it.
 */
export function welcomeTipsDue(onboardingCompleted: boolean, showOnNewDevices: boolean, seenHere: boolean): boolean {
  if (seenHere) return false;
  return !onboardingCompleted || showOnNewDevices;
}

/**
 * The apps the bar holds, as a list in the interface language: Calendar and
 * Contacts only when the policy keeps them on (#1562), Settings always.
 */
export function sidebarTipApps(locale: string, names: { calendar?: string; contacts?: string; settings: string }): string {
  const apps = [names.calendar, names.contacts, names.settings].filter((name): name is string => !!name);
  try {
    return new Intl.ListFormat(locale, { type: "conjunction" }).format(apps);
  } catch {
    return apps.join(", ");
  }
}

/**
 * First-run tips. `list` sits above the message list (phones, and layouts
 * without a reading pane beside the list); `pane` is a card in the empty
 * reading pane, so the list keeps its rows (mail-15).
 */
export function WelcomeBanner({ variant = "list" }: { variant?: "list" | "pane" }) {
  const t = useTranslations("welcome");
  const tDesktop = useTranslations("uxp2_desktop");
  const tSidebar = useTranslations("sidebar");
  const locale = useLocale();
  const calendarEnabled = usePolicyStore((s) => s.isFeatureEnabled("calendarEnabled"));
  const contactsEnabled = usePolicyStore((s) => s.isFeatureEnabled("contactsEnabled"));
  const router = useRouter();
  const { startTour } = useTour();
  const onboardingCompleted = useSettingsStore((s) => s.onboardingCompleted);
  const showOnboardingOnNewDevices = useSettingsStore((s) => s.showOnboardingOnNewDevices);
  const updateSetting = useSettingsStore((s) => s.updateSetting);
  const [visible, setVisible] = useState(false);
  const [dismissed, setDismissed] = useState(false);
  // A phone has no keyboard shortcuts and keeps the apps in the bottom bar.
  const { isMobile } = useDeviceDetection();

  useEffect(() => {
    // One-time migration: if the legacy per-device flag is set but the synced
    // setting isn't yet, mirror it into synced state so the user isn't shown
    // the banner again on this device after the upgrade.
    try {
      const legacy = localStorage.getItem(ONBOARDING_KEY) === "true";
      if (legacy && !onboardingCompleted) {
        updateSetting("onboardingCompleted", true);
      }
    } catch { /* localStorage unavailable */ }
  }, [onboardingCompleted, updateSetting]);

  useEffect(() => {
    setVisible(welcomeTipsDue(onboardingCompleted, showOnboardingOnNewDevices, seenOnThisDevice()));
  }, [onboardingCompleted, showOnboardingOnNewDevices]);

  const dismiss = useCallback(() => {
    setDismissed(true);
    updateSetting("onboardingCompleted", true);
    try {
      localStorage.setItem(ONBOARDING_KEY, "true");
    } catch { /* localStorage unavailable */ }
  }, [updateSetting]);

  // No Escape handler: Escape closes whatever has the focus (a message, a
  // dialog, a selection) and must not hide these tips for good (R8). The X
  // and "Got it" dismiss them.

  if (!visible) return null;

  // A Callout (banner.tsx) in the tip colours: a strip above the list, a card in the empty pane.
  const tips = (
    <ul>
      {/* The desktop app answers the keys Windows mail apps use, not single letters (desktop-p2-12). */}
      <li>{isMobile ? t("tip_compose_touch") : isDesktopApp() ? tDesktop("tip_compose_keys", { keys: formatShortcutCombo("Mod + N") }) : t("tip_compose")}</li>
      {!isMobile && isDesktopApp() && <li>{tDesktop("tip_palette_keys", { keys: formatShortcutCombo("Mod + K") })}</li>}
      {!isMobile && <li>{t("tip_shortcuts")}</li>}
      <li>{t(isMobile ? "tip_sidebar_apps_touch" : "tip_sidebar_apps", {
        apps: sidebarTipApps(locale, {
          calendar: calendarEnabled ? tSidebar("calendar") : undefined,
          contacts: contactsEnabled ? tSidebar("contacts") : undefined,
          settings: tSidebar("settings"),
        }),
      })}</li>
      <li>{t("tip_settings")}</li>
    </ul>
  );

  return (
    <Banner
      role="complementary"
      aria-label={t("title")}
      data-welcome={variant}
      variant="tip"
      layout="callout"
      title={t("title")}
      icon={<Lightbulb />}
      onDismiss={dismiss}
      dismissLabel={t("dismiss")}
      dismissed={dismissed}
      className={
        variant === "pane"
          ? "mt-8 mx-auto max-w-md text-start max-h-[min(24rem,40dvh)] overflow-y-auto"
          : "max-h-[min(24rem,40dvh)] [@media(max-height:480px)]:max-h-[30dvh] overflow-y-auto"
      }
      data-flush={variant === "list" ? "" : undefined}
      onTransitionEnd={() => {
        if (dismissed) setVisible(false);
      }}
      actions={
        <>
          <Button variant="secondary" size="sm" leadingIcon={<PlayCircle className="xs-ic" />} onClick={() => { dismiss(); startTour(); }}>
            {t("start_tour")}
          </Button>
          <Button variant="secondary" size="sm" leadingIcon={<Settings className="xs-ic" />} onClick={() => { dismiss(); router.push('/settings'); }}>
            {t("settings")}
          </Button>
          <Button variant="primary" size="sm" onClick={dismiss}>
            {t("got_it")}
          </Button>
        </>
      }
    >
      {tips}
    </Banner>
  );
}
