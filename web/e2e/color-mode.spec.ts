// SPDX-License-Identifier: AGPL-3.0-only
//
// XploreSuite e2e: the one light/dark preference ('system' | 'light' | 'dark',
// web/lib/xploresuite/color-mode.ts) on the built bundle, through the shared bar's toggle,
// Settings > Appearance, reloads, a second browser and the account sync (the emulated server
// keeps the Inbox's private metadata, where the preference follows the user).
//
// The bug these guard: light was picked and the app went back to dark, because the mode was
// kept in five places and an older "dark" (the account's copy, written by earlier test runs)
// won over the newer pick; the bar's "follow system" was not even counted as a pick.
//
// Every test puts the account back to "system" afterwards (and the emulated server is reset
// before each test), so no run leaves an account in dark mode.
import type { Browser, Page } from "@playwright/test";
import { test, expect, signIn, expectMailReady, barThemeSwitch, openBarAccountMenu, consoleToolbar, type Mock } from "./support/fixtures";
import { XS_E2E_ORIGIN } from "./support/env";

type Pref = "system" | "light" | "dark";
const DOMAINS = "/admin/en/Management/x:Domain";
const APPEARANCE = "/webmail/en/settings/appearance";
const NAMESPACE = "org.xploresuite.";

/** The shard of a plain setting (lib/settings-metadata-sync shardOf: FNV-1a of the name, mod 8). */
function shardOf(name: string): number {
  let hash = 0x811c9dc5;
  for (let i = 0; i < name.length; i++) {
    hash ^= name.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0) % 8;
}
const MODE_SHARD = `${NAMESPACE}settings.shard.${shardOf("theme")}`;

/** The account's copy of the mode: {v, at}, {at} for "the default", or null when never synced. */
async function accountMode(mock: Mock): Promise<{ v?: string; at: number } | null> {
  const { privateMetadata } = await mock.metadata();
  const shard = privateMetadata[MODE_SHARD] as Record<string, { v?: string; at: number }> | undefined;
  return shard?.theme ?? null;
}

async function expectAccountMode(mock: Mock, pref: Pref): Promise<void> {
  await expect.poll(async () => (await accountMode(mock))?.v ?? "(none)", {
    message: `the account's mode becomes ${pref}`,
    timeout: 20_000,
  }).toBe(pref);
}

/** Another device chose `pref` an hour ago. */
async function accountChose(mock: Mock, pref: Pref): Promise<void> {
  await mock.setMetadata({ privateMetadata: { [MODE_SHARD]: { theme: { v: pref, at: Date.now() - 3600_000 } } } });
}

async function expectShown(page: Page, mode: "light" | "dark"): Promise<void> {
  const html = page.locator("html");
  await expect(html).toHaveAttribute("data-xs-mode", mode);
  await expect(html).toHaveClass(new RegExp(`\\b${mode}\\b`));
  await expect(html).not.toHaveClass(new RegExp(`\\b${mode === "dark" ? "light" : "dark"}\\b`));
}

async function storedPref(page: Page): Promise<string | null> {
  return page.evaluate(() => localStorage.getItem("xs-theme"));
}

/** The mode the bar's toggle shows: it is labelled with the other one ("Switch to light mode" in dark). */
async function barShown(page: Page): Promise<"light" | "dark"> {
  const label = (await barThemeSwitch(page).getAttribute("aria-label")) ?? "";
  return /to light/i.test(label) ? "dark" : "light";
}

/** The preference the bar's account menu has checked (System, Light or Dark). */
async function barPref(page: Page): Promise<Pref> {
  const menu = await openBarAccountMenu(page);
  const checked = menu.getByRole("menuitemradio", { checked: true });
  await expect(checked).toBeVisible();
  const name = ((await checked.textContent()) ?? "").trim().toLowerCase();
  await page.keyboard.press("Escape");
  await expect(checked).toBeHidden();
  return name.startsWith("system") ? "system" : name.startsWith("dark") ? "dark" : "light";
}

/** Picks a preference on the bar: the light/dark toggle when it changes what is shown, else the account menu's choice. */
async function pickOnBar(page: Page, pref: Pref): Promise<void> {
  await expect(barThemeSwitch(page)).toBeVisible();
  if (pref !== "system" && (await barShown(page)) !== pref) {
    await barThemeSwitch(page).click();
  } else {
    const menu = await openBarAccountMenu(page);
    await menu.getByRole("menuitemradio", { name: new RegExp(`^${pref}$`, "i") }).click();
    await page.keyboard.press("Escape");
    await expect(menu).toBeHidden();
  }
  expect(await barPref(page)).toBe(pref);
}

function appearanceButton(page: Page, label: "Light" | "Dark" | "System") {
  return page.getByRole("group", { name: "Light or dark" }).getByRole("button", { name: label, exact: true });
}

async function openAppearance(page: Page): Promise<void> {
  await page.goto(APPEARANCE);
  await expect(page.getByRole("group", { name: "Light or dark" })).toBeVisible({ timeout: 30_000 });
}

/**
 * Puts the account back to "system" the way a user does (the bar), and waits until the server
 * has it. A test that never got as far as the app has nothing to put back.
 */
async function restoreSystem(page: Page, mock: Mock): Promise<void> {
  if (page.isClosed()) return;
  const inApp = await page.evaluate(() => typeof (window as { XploreSuiteShell?: unknown }).XploreSuiteShell === "object").catch(() => false);
  if (!inApp || !(await accountMode(mock))) return;
  await page.evaluate(() => (window as unknown as { XploreSuiteShell: { setThemePreference(p: string): void } }).XploreSuiteShell.setThemePreference("system"));
  await expectAccountMode(mock, "system");
}

test.afterEach(async ({ page, mock }) => {
  await restoreSystem(page, mock);
});

test.describe("the light/dark preference", () => {
  test("light picked on the bar stays light after a reload, over an older dark in the account", async ({ page, mock }) => {
    await accountChose(mock, "dark");
    await page.emulateMedia({ colorScheme: "light" });
    await signIn(page);
    await expectMailReady(page);
    // A browser that never picked takes the account's mode.
    await expectShown(page, "dark");

    await pickOnBar(page, "light");
    await expectShown(page, "light");
    await expectAccountMode(mock, "light");

    await page.reload();
    await expectMailReady(page);
    await expectShown(page, "light");
    // The start-up sync round has run (it reads the account at once): still light.
    await page.waitForTimeout(4_000);
    await expectShown(page, "light");
    expect(await storedPref(page)).toBe("light");
    expect((await accountMode(mock))?.v).toBe("light");
  });

  test('"follow system" picked on the bar is a pick too: the older dark in the account does not come back', async ({ page, mock }) => {
    await accountChose(mock, "dark");
    await page.emulateMedia({ colorScheme: "light" });
    await signIn(page);
    await expectMailReady(page);
    await expectShown(page, "dark");

    await pickOnBar(page, "system");
    await expectShown(page, "light");
    await expectAccountMode(mock, "system");

    await page.reload();
    await expectMailReady(page);
    await page.waitForTimeout(4_000);
    await expectShown(page, "light");
    expect(await storedPref(page)).toBe("system");
  });

  test("light picked in one browser is what another browser shows after signing in", async ({ page, mock, browser }) => {
    await page.emulateMedia({ colorScheme: "dark" });
    await signIn(page);
    await expectMailReady(page);
    await openAppearance(page);
    await appearanceButton(page, "Light").click();
    await expectShown(page, "light");
    await expectAccountMode(mock, "light");

    const other = await secondBrowser(browser);
    try {
      await signIn(other);
      await expectMailReady(other);
      // The OS is dark there; the account's pick wins over the default "system".
      await expectShown(other, "light");
      expect(await storedPref(other)).toBe("light");
    } finally {
      await other.context().close();
    }
  });

  test("system follows the OS colour scheme live, on mail and on the console", async ({ page, mock }) => {
    await page.emulateMedia({ colorScheme: "light" });
    await signIn(page);
    await expectMailReady(page);
    await openAppearance(page);
    await appearanceButton(page, "Dark").click();
    await appearanceButton(page, "System").click();
    await expect(appearanceButton(page, "System")).toHaveAttribute("aria-pressed", "true");
    await expectShown(page, "light");

    await page.emulateMedia({ colorScheme: "dark" });
    await expectShown(page, "dark");
    await page.emulateMedia({ colorScheme: "light" });
    await expectShown(page, "light");

    await page.goto(DOMAINS);
    await expect(consoleToolbar(page)).toBeVisible({ timeout: 30_000 });
    await expectShown(page, "light");
    await page.emulateMedia({ colorScheme: "dark" });
    await expectShown(page, "dark");
    expect(await barPref(page)).toBe("system");
    await page.emulateMedia({ colorScheme: "light" });
    await expectShown(page, "light");
    await expectAccountMode(mock, "system");
  });

  test("the bar's toggle switches attribute, class and tokens together, without a reload", async ({ page }) => {
    // A browser that cached the unhashed shell files as immutable (servers before 2026-12-04) ran an
    // old xs-shell.js that toggled .dark but left data-xs-mode, so [data-xs-mode] tokens showed the
    // other mode until a reload. The pages now ask for these files with the build id.
    const unversioned: string[] = [];
    page.on("request", (r) => {
      const u = new URL(r.url());
      if (/\/branding\/xploresuite\/xs-(shell\.js|tokens\.css|theme-boot\.js)$/.test(u.pathname) && !u.searchParams.get("v")) unversioned.push(u.pathname);
    });
    await page.emulateMedia({ colorScheme: "light" });
    await signIn(page);
    await expectMailReady(page);
    const token = () => page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue("--xs-c-bg").trim());
    // a reload would start a new window object, without this mark
    await page.evaluate(() => { (window as unknown as { xsNoReload?: boolean }).xsNoReload = true; });

    const seen: Record<string, string> = {};
    const step = async (pref: Pref, shown: "light" | "dark") => {
      await pickOnBar(page, pref);
      await expectShown(page, shown);
      await expect.poll(() => storedPref(page)).toBe(pref);
      const t = await token();
      expect(t, `--xs-c-bg in ${shown}`).not.toBe("");
      if (seen[shown]) expect(t, `--xs-c-bg in ${shown} is the same each time`).toBe(seen[shown]);
      seen[shown] = t;
    };
    await step("light", "light");
    await step("dark", "dark");
    expect(seen.light).not.toBe(seen.dark);
    await step("system", "light");
    await page.emulateMedia({ colorScheme: "dark" });
    await expectShown(page, "dark");
    expect(await token()).toBe(seen.dark);
    await step("light", "light");
    await step("dark", "dark");
    await step("system", "dark");
    await page.emulateMedia({ colorScheme: "light" });
    await expectShown(page, "light");
    expect(await token()).toBe(seen.light);

    expect(await page.evaluate(() => (window as unknown as { xsNoReload?: boolean }).xsNoReload), "no reload in between").toBe(true);
    expect(unversioned, "the shell files are asked for with the build id").toEqual([]);
  });

  test("the bar and Settings > Appearance agree, both ways", async ({ page, mock }) => {
    await page.emulateMedia({ colorScheme: "light" });
    await signIn(page);
    await openAppearance(page);

    // Settings -> bar
    await appearanceButton(page, "Dark").click();
    await expectShown(page, "dark");
    expect(await barPref(page)).toBe("dark");
    await appearanceButton(page, "Light").click();
    await expectShown(page, "light");
    expect(await barPref(page)).toBe("light");

    // bar -> Settings (toggle: light -> dark; account menu: System; toggle from system in light: dark -> light)
    await barThemeSwitch(page).click();
    await expectShown(page, "dark");
    await expect(appearanceButton(page, "Dark")).toHaveAttribute("aria-pressed", "true");
    await pickOnBar(page, "system");
    await expect(appearanceButton(page, "System")).toHaveAttribute("aria-pressed", "true");
    await expectShown(page, "light");
    await barThemeSwitch(page).click();
    await expect(appearanceButton(page, "Dark")).toHaveAttribute("aria-pressed", "true");
    await expectShown(page, "dark");
    await barThemeSwitch(page).click();
    await expect(appearanceButton(page, "Light")).toHaveAttribute("aria-pressed", "true");
    await expectShown(page, "light");

    await expectAccountMode(mock, "light");
    await page.reload();
    await expect(appearanceButton(page, "Light")).toHaveAttribute("aria-pressed", "true", { timeout: 30_000 });
    expect(await barPref(page)).toBe("light");
  });
});

/** A second browser of the same user (its own storage), whose OS is dark. */
async function secondBrowser(browser: Browser): Promise<Page> {
  const context = await browser.newContext({
    baseURL: XS_E2E_ORIGIN, colorScheme: "dark", locale: "en-US", timezoneId: "Asia/Kolkata", viewport: { width: 1440, height: 900 },
  });
  // As the fixtures do for the first page: nothing leaves the test server.
  await context.route((url) => url.origin !== XS_E2E_ORIGIN && /^(https?|wss?):$/.test(url.protocol), (route) => route.abort("blockedbyclient"));
  return context.newPage();
}
