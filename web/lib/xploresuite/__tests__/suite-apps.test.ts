import { describe, expect, it } from "vitest";
import { DEFAULT_SWITCHER_APPS } from "@/components/ui/app-switcher";
import {
  filterSuiteApps,
  suiteAppAvailability,
  translateSuiteApps,
  type SuiteAppInputs,
} from "../suite-apps";

// The one rule the top bar's app grid and the app rail read (lib/xploresuite/suite-apps.ts).

const ALL: SuiteAppInputs = {
  supportsCalendar: true,
  calendarEnabled: true,
  supportsContacts: true,
  contactsEnabled: true,
  supportsFiles: true,
  filesEnabled: true,
  officeEnabled: true,
  isStalwartAdmin: true,
};
const ids = (inputs: Partial<SuiteAppInputs>, current?: string | null) =>
  filterSuiteApps(DEFAULT_SWITCHER_APPS, suiteAppAvailability({ ...ALL, ...inputs }), current).map((a) => a.id);

describe("suiteAppAvailability", () => {
  it("everything on: every app, in the grid's order", () => {
    expect(ids({})).toEqual(["mail", "calendar", "contacts", "files", "docs", "sheets", "slides", "account", "admin", "settings"]);
  });

  it("a mail-only session (no calendars, contacts or FileNode capability, no console): Mail, Account and Settings", () => {
    expect(ids({ supportsCalendar: false, supportsContacts: false, supportsFiles: false, isStalwartAdmin: false })).toEqual([
      "mail",
      "account",
      "settings",
    ]);
  });

  it.each([
    ["the server has no calendars", { supportsCalendar: false }],
    ["the admin turned the calendar off", { calendarEnabled: false }],
  ])("calendar: hidden when %s", (_why, inputs) => {
    expect(ids(inputs)).not.toContain("calendar");
    expect(ids(inputs)).toContain("contacts");
  });

  it.each([
    ["the account has no contacts", { supportsContacts: false }],
    ["the admin turned contacts off", { contactsEnabled: false }],
  ])("contacts: hidden when %s", (_why, inputs) => {
    expect(ids(inputs)).not.toContain("contacts");
    expect(ids(inputs)).toContain("calendar");
  });

  it.each([
    ["the account has no FileNode", { supportsFiles: false }],
    ["the admin turned Files off", { filesEnabled: false }],
  ])("files: hidden when %s, and Docs, Sheets and Slides with it", (_why, inputs) => {
    const list = ids(inputs);
    for (const id of ["files", "docs", "sheets", "slides"]) expect(list).not.toContain(id);
    expect(list).toContain("contacts");
  });

  it("docs, sheets, slides: hidden without the office editor, Files stays", () => {
    const list = ids({ officeEnabled: false });
    expect(list).toContain("files");
    for (const id of ["docs", "sheets", "slides"]) expect(list).not.toContain(id);
  });

  it("admin: only when a login may open the console", () => {
    expect(ids({ isStalwartAdmin: false })).not.toContain("admin");
    expect(ids({ isStalwartAdmin: true })).toContain("admin");
  });

  it("mail, account and settings are never gated", () => {
    const none = { supportsCalendar: false, supportsContacts: false, supportsFiles: false, officeEnabled: false, isStalwartAdmin: false };
    expect(ids(none)).toEqual(["mail", "account", "settings"]);
  });
});

describe("filterSuiteApps", () => {
  it("keeps the app the page belongs to (the admin panel before its check answers)", () => {
    expect(ids({ isStalwartAdmin: false }, "admin")).toContain("admin");
  });

  it("keeps ids the rule doesn't know", () => {
    const apps = [{ id: "mail" }, { id: "plugin-x" }, { id: "calendar" }];
    expect(filterSuiteApps(apps, suiteAppAvailability({ ...ALL, supportsCalendar: false })).map((a) => a.id)).toEqual(["mail", "plugin-x"]);
  });
});

describe("translateSuiteApps", () => {
  it("names each app from the catalog: sidebar.* for the apps, top_bar.* for the office views and Account", () => {
    const named = translateSuiteApps(DEFAULT_SWITCHER_APPS, (key) => `<${key}>`);
    expect(Object.fromEntries(named.map((a) => [a.id, a.label]))).toEqual({
      mail: "<sidebar.mail>",
      calendar: "<sidebar.calendar>",
      contacts: "<sidebar.contacts>",
      files: "<sidebar.files>",
      docs: "<top_bar.docs>",
      sheets: "<top_bar.sheets>",
      slides: "<top_bar.slides>",
      account: "<top_bar.account>",
      admin: "<sidebar.admin>",
      settings: "<sidebar.settings>",
    });
  });

  it("leaves an unknown app its own name", () => {
    expect(translateSuiteApps([{ id: "x", label: "X", href: "/x" }], (k) => k)[0].label).toBe("X");
  });
});
