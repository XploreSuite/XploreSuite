// SPDX-License-Identifier: AGPL-3.0-only
"use client";
// Which of the suite's apps this session can open: the one rule the top bar's app grid
// (components/xploresuite/xs-top-bar.tsx) and the app rail (components/layout/navigation-rail.tsx)
// both read, so an app is offered in both or in neither.
//   mail, account, settings   always
//   calendar                  the server's calendars capability (calendar-store supportsCalendar, set
//                             at sign-in) and the calendarEnabled policy
//   contacts                  the account's contacts capability and the contactsEnabled policy
//   files                     the account's FileNode capability and the filesEnabled policy
//   docs, sheets, slides      Files' rule and the office editor built in (isXsOfficeEnabled)
//   admin                     a signed-in login may open the Stalwart console (useStalwartAdmin)
// The app the page belongs to is always kept (the admin panel's own Admin, before its check answers).
// Ids the rule doesn't know are kept.
import { useShallow } from "zustand/react/shallow";
import { useAuthStore } from "@/stores/auth-store";
import { useCalendarStore } from "@/stores/calendar-store";
import { usePolicyStore } from "@/stores/policy-store";
import { useSettingsStore } from "@/stores/settings-store";
import { useStalwartAdmin } from "@/hooks/use-stalwart-admin";
import { isXsOfficeEnabled } from "@/components/xploresuite/office/xs-office";
import { useOfficeAvailable } from "@/components/xploresuite/office/use-office-available";

/** What the rule reads. */
export interface SuiteAppInputs {
  supportsCalendar: boolean;
  calendarEnabled: boolean;
  supportsContacts: boolean;
  contactsEnabled: boolean;
  supportsFiles: boolean;
  filesEnabled: boolean;
  officeEnabled: boolean;
  isStalwartAdmin: boolean;
}

/** Each gated app: whether this session can open it. */
export interface SuiteAppAvailability {
  calendar: boolean;
  contacts: boolean;
  files: boolean;
  docs: boolean;
  sheets: boolean;
  slides: boolean;
  admin: boolean;
}

export function suiteAppAvailability(i: SuiteAppInputs): SuiteAppAvailability {
  const files = i.supportsFiles && i.filesEnabled;
  const office = files && i.officeEnabled;
  return {
    calendar: i.supportsCalendar && i.calendarEnabled,
    contacts: i.supportsContacts && i.contactsEnabled,
    files,
    docs: office,
    sheets: office,
    slides: office,
    admin: i.isStalwartAdmin,
  };
}

/** Whether app `id` is offered. */
export function isSuiteAppAvailable(available: SuiteAppAvailability, id: string): boolean {
  return Object.prototype.hasOwnProperty.call(available, id) ? available[id as keyof SuiteAppAvailability] : true;
}

/** `apps` less the ones this session can't open, in their order; `current` is kept. */
export function filterSuiteApps<A extends { id: string }>(
  apps: readonly A[],
  available: SuiteAppAvailability,
  current?: string | null,
): A[] {
  return apps.filter((a) => a.id === current || isSuiteAppAvailable(available, a.id));
}

/** The rule's inputs from the session, the admin's policy and the build. */
export function useSuiteAppAvailability(): SuiteAppAvailability {
  const supportsCalendar = useCalendarStore((s) => s.supportsCalendar);
  const client = useAuthStore((s) => s.client);
  const gates = usePolicyStore(
    useShallow((s) => ({
      calendarEnabled: s.isFeatureEnabled("calendarEnabled"),
      contactsEnabled: s.isFeatureEnabled("contactsEnabled"),
      filesEnabled: s.isFeatureEnabled("filesEnabled"),
    })),
  );
  const isStalwartAdmin = useStalwartAdmin();
  // Docs, Sheets and Slides: the build has the editor and the server was not found without it.
  const office = useOfficeAvailable();
  return suiteAppAvailability({
    supportsCalendar,
    supportsContacts: client?.supportsContacts() ?? false,
    supportsFiles: client?.supportsFiles() ?? false,
    officeEnabled: isXsOfficeEnabled() && office !== "absent",
    isStalwartAdmin,
    ...gates,
  });
}

/** The page's own additions to the grid (components/xploresuite/suite-extra-apps.tsx): whether
 *  Tasks are an app of their own (#1698: the calendar's rule above, the calendarTasksEnabled policy
 *  and the user's two settings, as the rail has them), and whether the user may add sidebar apps. */
export interface SuiteExtraAvailability {
  tasks: boolean;
  addApp: boolean;
}

export function useSuiteExtraAvailability(): SuiteExtraAvailability {
  const { calendar } = useSuiteAppAvailability();
  const tasksPolicy = usePolicyStore((s) => s.isFeatureEnabled("calendarTasksEnabled"));
  const addApp = usePolicyStore((s) => s.isFeatureEnabled("sidebarAppsEnabled"));
  const tasksChosen = useSettingsStore((s) => s.enableCalendarTasks && s.showTasksApp);
  return { tasks: calendar && tasksPolicy && tasksChosen, addApp };
}

/** `apps` as this session can open them (see the rule above); `current` is always kept. */
export function useAvailableSuiteApps<A extends { id: string }>(apps: readonly A[], current?: string | null): A[] {
  return filterSuiteApps(apps, useSuiteAppAvailability(), current);
}

/** The translation key of each suite app's name, as the top bar and the rail show it. */
export const SUITE_APP_LABEL_KEY: Record<string, string> = {
  mail: "sidebar.mail",
  calendar: "sidebar.calendar",
  contacts: "sidebar.contacts",
  files: "sidebar.files",
  docs: "top_bar.docs",
  sheets: "top_bar.sheets",
  slides: "top_bar.slides",
  account: "top_bar.account",
  admin: "sidebar.admin",
  settings: "sidebar.settings",
};

/** `apps` with their names translated (`t` from the catalog's root); unknown ids keep theirs. */
export function translateSuiteApps<A extends { id: string; label: string }>(apps: readonly A[], t: (key: string) => string): A[] {
  return apps.map((a) => (SUITE_APP_LABEL_KEY[a.id] ? { ...a, label: t(SUITE_APP_LABEL_KEY[a.id]) } : a));
}
