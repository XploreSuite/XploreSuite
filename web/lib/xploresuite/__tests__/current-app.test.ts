import { describe, expect, it } from "vitest";
import { appRelativePath, normSuitePath, suiteAppForPath, type SuiteApp } from "../current-app";

// The shell's app list (brand/brand.json "apps").
const APPS: SuiteApp[] = [
  { id: "mail", label: "Mail", href: "/webmail/" },
  { id: "calendar", label: "Calendar", href: "/webmail/calendar" },
  { id: "contacts", label: "Contacts", href: "/webmail/contacts" },
  { id: "files", label: "Files", href: "/webmail/files" },
  { id: "docs", label: "Docs", href: "/webmail/files?office=docs" },
  { id: "account", label: "Account", href: "/account/" },
  { id: "admin", label: "Admin", href: "/admin/" },
  { id: "settings", label: "Settings", href: "/webmail/settings" },
];
const id = (path: string) => suiteAppForPath(APPS, path)?.id ?? null;

describe("normSuitePath", () => {
  it.each([
    ["/webmail/de/calendar", "/webmail/calendar"],
    ["/webmail/pt-BR/mail/inbox", "/webmail/mail/inbox"],
    ["/webmail/zh-TW", "/webmail"],
    ["/admin/de/users", "/admin/users"],
    ["/account/de", "/account"],
    ["/webmail/en/admin/users", "/admin/users"],
    ["/webmail/account", "/account"],
    ["/webmail/en/setup", "/admin"],
    ["/setup", "/admin"],
    ["/webmail/calendar", "/webmail/calendar"],
  ])("%s -> %s", (from, to) => expect(normSuitePath(from)).toBe(to));
});

describe("suiteAppForPath", () => {
  it.each([
    ["/webmail/", "mail"],
    ["/webmail", "mail"],
    ["/webmail/en/mail/inbox/M1", "mail"],
    ["/webmail/de/calendar", "calendar"],
    ["/webmail/en/calendar/week", "calendar"],
    ["/webmail/en/contacts", "contacts"],
    ["/webmail/en/files", "files"],
    ["/webmail/en/settings/appearance", "settings"],
    ["/webmail/en/admin/domains", "admin"],
    ["/webmail/en/account", "account"],
    ["/webmail/en/setup", "admin"],
    ["/admin/", "admin"],
    ["/elsewhere", null],
  ])("%s is %s", (path, app) => expect(id(path)).toBe(app));

  it("never matches the query-only variants (Docs is Files on a path)", () => {
    expect(id("/webmail/files")).toBe("files");
  });

  it("does not take a longer name for a prefix (/webmail/calendarx is mail)", () => {
    expect(id("/webmail/calendarx")).toBe("mail");
  });
});

describe("appRelativePath", () => {
  it.each([
    ["/webmail/en/settings", "/settings"],
    ["/webmail/settings", "/settings"],
    ["/settings", "/settings"],
    ["/webmail/", "/"],
    ["/webmail", "/"],
    ["/webmail/de/calendar/week", "/calendar/week"],
    ["/admin/en/domains", "/admin/domains"],
    ["/account/en", "/account"],
    ["/webmail/en/setup", "/admin"],
  ])("%s -> %s", (from, to) => expect(appRelativePath(from)).toBe(to));
});
