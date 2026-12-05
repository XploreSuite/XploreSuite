// SPDX-License-Identifier: AGPL-3.0-only
//
// XploreSuite e2e: the suite's apps in the desktop rail and the top bar's app grid, by the one rule
// (lib/xploresuite/suite-apps.ts). The emulator offers mail only unless a test turns its suite apps
// on (POST /__xs-mock/suite-apps?on=1: the calendars, contacts and FileNode capabilities, empty
// data). The e2e account is an admin by the console's own rule (/api/account and /api/schema,
// lib/admin/lite-console-admin.ts); the "forbidden" scenario makes it a plain account.
// - mail only: the rail lists Mail and Admin, the grid Mail, Account, Admin and Settings
// - suite apps on: Mail, Calendar, Contacts, Files, Docs, Sheets, Slides, Admin, in the grid's order
//   in both; Calendar, Contacts and Files each open on their empty state, with no page error
// - a plain account: no Admin in either
import type { Page } from "@playwright/test";
import { XS_E2E_ORIGIN } from "./support/env";
import { test, expect, signIn, expectMailReady, sharedBar } from "./support/fixtures";

test.use({ viewport: { width: 1440, height: 900 } });

const RAIL = "[data-xs-rail-root] nav [data-xs-rail-item]";

async function suiteApps(page: Page, on: boolean): Promise<void> {
  const res = await page.request.post(`${XS_E2E_ORIGIN}/__xs-mock/suite-apps?on=${on ? 1 : 0}`);
  expect(res.ok(), `mock control /suite-apps answered ${res.status()}`).toBe(true);
}

/** The rail's apps, once the admin check has answered (Admin shows when it does, or never). */
async function railApps(page: Page): Promise<string[]> {
  await expect(page.locator(RAIL).first()).toBeVisible();
  return page.locator(RAIL).evaluateAll((els) => els.map((el) => (el as HTMLElement).dataset.xsApp ?? ""));
}

async function gridApps(page: Page): Promise<string[]> {
  await sharedBar(page).getByRole("button", { name: "All apps" }).click();
  const apps = page.locator(".xs-switcher-app");
  await expect(apps.first()).toBeVisible();
  const ids = await apps.evaluateAll((els) => els.map((el) => (el as HTMLElement).dataset.app ?? ""));
  await page.keyboard.press("Escape");
  return ids;
}

test("mail only: the rail and the grid offer what the session can open", async ({ page }) => {
  await signIn(page);
  await expectMailReady(page);
  await expect.poll(() => railApps(page)).toEqual(["mail", "admin"]);
  expect(await gridApps(page)).toEqual(["mail", "account", "admin", "settings"]);
});

test("suite apps on: the grid's apps in both, and each opens on its empty state", async ({ page }) => {
  await suiteApps(page, true);
  await signIn(page);
  await expectMailReady(page);
  const suite = ["mail", "calendar", "contacts", "files", "docs", "sheets", "slides", "admin"];
  await expect.poll(() => railApps(page)).toEqual(suite);
  expect(await gridApps(page)).toEqual(["mail", "calendar", "contacts", "files", "docs", "sheets", "slides", "account", "admin", "settings"]);
  await expect(page.locator('[data-xs-rail-root] [data-xs-app="mail"]')).toHaveAttribute("aria-current", "page");

  const open = async (id: string, section: string) => {
    await page.locator(`[data-xs-rail-root] [data-xs-app="${id}"]`).click();
    await expect(page.locator(`[data-xs-rail-root] [data-xs-app="${id}"]`)).toHaveAttribute("aria-current", "page");
    await expect(sharedBar(page).locator(".xs-top-sect")).toHaveText(section);
    await expect(page.locator(".xs-app[aria-current='page']")).toHaveCount(1);
  };

  await open("calendar", "Calendar");
  await expect(page.getByRole("button", { name: /^Today/ }).first()).toBeVisible();
  await test.info().attach("calendar", { body: await page.screenshot(), contentType: "image/png" });

  await open("contacts", "Contacts");
  await expect(page.getByText("No contacts yet").first()).toBeVisible();
  await test.info().attach("contacts", { body: await page.screenshot(), contentType: "image/png" });

  await open("files", "Files");
  await expect(page.getByText("No files yet").first()).toBeVisible();
  await test.info().attach("files", { body: await page.screenshot(), contentType: "image/png" });

  // no error panel in any of them (the guards fixture fails the test on an uncaught page error)
  await expect(page.locator('[role="alert"]').filter({ hasText: /error|failed|went wrong/i })).toHaveCount(0);
});

test("a plain account (the console refuses it): no Admin in the rail or the grid", async ({ page, mock }) => {
  await suiteApps(page, true);
  await mock.scenario("forbidden");
  await signIn(page);
  await expectMailReady(page);
  // the check has answered once /api/account was refused
  await expect.poll(async () => (await mock.log()).requests.some((r) => r.path === "/api/account" && r.status === 403)).toBe(true);
  expect(await railApps(page)).toEqual(["mail", "calendar", "contacts", "files", "docs", "sheets", "slides"]);
  expect(await gridApps(page)).not.toContain("admin");
});
