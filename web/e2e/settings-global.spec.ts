// SPDX-License-Identifier: AGPL-3.0-only
//
// XploreSuite e2e: the suite's ONE Settings (web/lib/settings-routes.ts), on the built bundle.
//   - reachable the same way from every app: the shared bar's app grid (mail, calendar, contacts,
//     files, a document's page, the admin console), the web app's rail, the console's user menu;
//   - app-neutral addresses /<locale>/settings/<section>, Mail's pages under /settings/mail/;
//   - old addresses (mail-era tabs, folded tabs, moved sections) land on the new ones;
//   - one theme preference: the bar's toggle and Settings > Appearance show the same mode, and a
//     theme or mode picked in Settings changes an open document tab at once, without a reload.
//
// Every test that changes the theme puts it back (Calm Indigo, follow system).
import type { Page } from "@playwright/test";
import { test, expect, signIn, expectMailReady, barThemeSwitch, consoleToolbar, sharedBar } from "./support/fixtures";

const SETTINGS = /\/webmail\/[a-z-]+\/settings(\/|$)/;

async function expectSettingsPage(page: Page, path: RegExp = SETTINGS): Promise<void> {
  await expect.poll(() => new URL(page.url()).pathname, { timeout: 30_000 }).toMatch(path);
  await expect(page.getByRole("navigation", { name: "Settings" }).first()).toBeVisible({ timeout: 30_000 });
}

/** Opens the shared bar's app grid and picks Settings. */
async function openSettingsFromBarGrid(page: Page): Promise<void> {
  const bar = sharedBar(page);
  await expect(bar).toBeVisible({ timeout: 30_000 });
  await bar.locator('.xs-top-tools button[aria-haspopup="dialog"]').click();
  const entry = page.locator('.xs-switcher-app[data-app="settings"]');
  await expect(entry).toBeVisible();
  await entry.click();
}

async function restoreTheme(page: Page): Promise<void> {
  if (page.isClosed()) return;
  await page
    .evaluate(() => {
      const shell = (window as unknown as { XploreSuiteShell?: { setTheme(id: string): void; setThemePreference(p: string): void } }).XploreSuiteShell;
      shell?.setTheme("calm-indigo");
      shell?.setThemePreference("system");
    })
    .catch(() => undefined);
}

test.describe("one Settings for the whole suite", () => {
  test("the nav lists Account, Appearance, Language & region, Notifications, Security, then each app", async ({ page }) => {
    await signIn(page);
    await expectMailReady(page);
    await page.goto("/webmail/en/settings/appearance");
    await expectSettingsPage(page, /\/settings\/appearance$/);
    const nav = page.getByRole("navigation", { name: "Settings" }).first();
    const labels = await nav.locator('[data-testid^="settings-tab-"], [data-testid^="settings-heading-"]').allInnerTexts();
    expect(labels.slice(0, 5)).toEqual(["Account", "Appearance", "Language & region", "Notifications", "Security"]);
    const mail = labels.indexOf("Mail");
    expect(mail).toBe(5);
    // Then the other apps in suite order. Calendar and Files/Docs are listed only when the server offers
    // them (the e2e server has neither), so the order is checked over the apps that are there.
    const apps = ["Mail", "Calendar", "Contacts", "Files", "Docs, Sheets & Slides"]
      .map((name) => labels.indexOf(name))
      .filter((i) => i >= 0);
    expect(apps).toContain(labels.indexOf("Contacts"));
    expect(apps).toEqual([...apps].sort((a, b) => a - b));
    // Mail's pages sit under Mail and open at /settings/mail/<page>.
    await nav.getByTestId("settings-tab-reading").click();
    await expect.poll(() => new URL(page.url()).pathname).toMatch(/\/settings\/mail\/reading$/);
    await nav.getByTestId("settings-tab-general").click();
    await expect.poll(() => new URL(page.url()).pathname).toMatch(/\/settings\/language$/);
    await expect(page.getByRole("heading", { name: "Language & region", level: 1 })).toBeVisible();
  });

  for (const app of [
    { name: "mail", start: "/webmail/en/" },
    { name: "calendar", start: "/webmail/en/calendar" },
    { name: "contacts", start: "/webmail/en/contacts" },
    { name: "files", start: "/webmail/en/files" },
    { name: "a document's page", start: "/webmail/en/files?office=docs" },
    { name: "the admin console", start: "/admin/en/Management/x:Domain" },
  ]) {
    test(`opens from ${app.name} through the bar's app grid`, async ({ page }) => {
      await signIn(page);
      await page.goto(app.start);
      await openSettingsFromBarGrid(page);
      await expectSettingsPage(page);
      // Back returns to the app it came from.
      await page.getByTestId("settings-back").first().click();
      await expect.poll(() => new URL(page.url()).pathname + new URL(page.url()).search, { timeout: 30_000 }).not.toMatch(/\/settings/);
    });
  }

  test("opens from the web app's rail and from the console's user menu", async ({ page }) => {
    await signIn(page);
    await expectMailReady(page);
    await page.locator('[data-tour="nav-settings"]').first().click();
    await expectSettingsPage(page);

    await page.goto("/admin/en/Management/x:Domain");
    await expect(consoleToolbar(page)).toBeVisible({ timeout: 30_000 });
    await consoleToolbar(page).getByRole("button", { name: "User menu" }).click();
    // exact: the console's own "Server settings" section is in the same menu.
    await page.getByRole("menuitem", { name: "Settings", exact: true }).click();
    await expectSettingsPage(page, /\/settings\/appearance$/);
  });

  test("old settings addresses land on the new ones", async ({ page }) => {
    await signIn(page);
    await expectMailReady(page);
    for (const [from, to, heading] of [
      ["/webmail/en/settings/reading", /\/settings\/mail\/reading$/, "Reading"],
      ["/webmail/en/settings/composing/signatures", /\/settings\/mail\/composing$/, "Composing"],
      ["/webmail/en/settings/templates", /\/settings\/mail\/composing$/, "Composing"],
      ["/webmail/en/settings/folders", /\/settings\/mail\/organize$/, null],
      ["/webmail/en/settings/email", /\/settings\/mail\/reading$/, "Reading"],
      ["/webmail/en/settings/general", /\/settings\/language$/, "Language & region"],
      ["/webmail/en/settings/mail", /\/settings\/mail\/message_list$/, "Message list"],
    ] as const) {
      await page.goto(from);
      await expectSettingsPage(page, to);
      if (heading) await expect(page.getByRole("heading", { name: heading, level: 1 })).toBeVisible();
    }
  });
});

test.describe("one theme preference", () => {
  test.afterEach(async ({ page }) => {
    await restoreTheme(page);
  });

  test("the bar's toggle and Settings > Appearance show the same mode", async ({ page }) => {
    await page.emulateMedia({ colorScheme: "light" });
    await signIn(page);
    await page.goto("/webmail/en/settings/appearance");
    const mode = page.getByRole("group", { name: "Light or dark" });
    await expect(mode).toBeVisible({ timeout: 30_000 });

    // bar -> Settings
    await expect(barThemeSwitch(page)).toHaveAttribute("aria-label", "Switch to dark mode");
    await barThemeSwitch(page).click();
    await expect(mode.getByRole("button", { name: "Dark", exact: true })).toHaveAttribute("aria-pressed", "true");
    await expect(page.locator("html")).toHaveAttribute("data-xs-mode", "dark");

    // Settings -> bar
    await mode.getByRole("button", { name: "Light", exact: true }).click();
    await expect(barThemeSwitch(page)).toHaveAttribute("aria-label", "Switch to dark mode");
    await expect(page.locator("html")).toHaveAttribute("data-xs-mode", "light");
    expect(await page.evaluate(() => localStorage.getItem("xs-theme"))).toBe("light");
  });

  test("a theme and a mode picked in Settings change an open document tab at once", async ({ page, context }) => {
    await page.emulateMedia({ colorScheme: "light" });
    await signIn(page);
    const doc = await context.newPage();
    await doc.emulateMedia({ colorScheme: "light" });
    await doc.goto("/webmail/en/files?office=docs");
    await expect(sharedBar(doc)).toBeVisible({ timeout: 30_000 });
    // A marker on the document's window survives everything but a reload. (Not "framenavigated":
    // Playwright fires it for same-document history changes too, which the Files page makes.)
    await doc.evaluate(() => { (window as unknown as { __xsNoReload?: boolean }).__xsNoReload = true; });

    await page.goto("/webmail/en/settings/appearance");
    const picker = page.getByTestId("xs-theme-picker");
    await expect(picker).toBeVisible({ timeout: 30_000 });
    await picker.getByRole("radio", { name: /Crisp Grid/ }).click();
    await expect(page.locator("html")).toHaveAttribute("data-xs-theme", "crisp-grid");
    await expect(doc.locator("html")).toHaveAttribute("data-xs-theme", "crisp-grid");

    await page.getByRole("group", { name: "Light or dark" }).getByRole("button", { name: "Dark", exact: true }).click();
    await expect(doc.locator("html")).toHaveAttribute("data-xs-mode", "dark");

    await picker.getByRole("radio", { name: /Calm Indigo/ }).click();
    await expect(doc.locator("html")).toHaveAttribute("data-xs-theme", "calm-indigo");
    expect(await doc.evaluate(() => (window as unknown as { __xsNoReload?: boolean }).__xsNoReload), "the document tab was not reloaded").toBe(true);
    await restoreTheme(doc);
    await doc.close();
  });
});
