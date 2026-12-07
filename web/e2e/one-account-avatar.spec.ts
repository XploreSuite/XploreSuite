// SPDX-License-Identifier: AGPL-3.0-only
//
// XploreSuite e2e: one account avatar, one app grid. The suite bar (components/xploresuite/
// xs-top-bar.tsx) holds the account menu, with what the account switcher offered
// (xs-account-items.tsx), and the app grid, with the page's extras after a rule
// (suite-extra-apps.tsx). The phone headers and Mountain View's own bar (MvTopBar) no longer draw
// an account button, a menu button, a logo or a grid of their own.
// - phone 390: one account avatar on the mail list and in the reading pane; the account menu
//   opens from the suite bar with the account entries
// - Mountain View on a desktop: one menu button, logo, grid and avatar; Tasks opens from the suite
//   grid; Add app is absent, as from the rail (the shipped policy turns sidebar apps and plugins off)
// Sidebar apps, Add app and plugin pages in the grid are covered by the unit tests
// (xs-top-bar.test.tsx).
import type { Locator, Page } from "@playwright/test";
import { XS_E2E_ORIGIN } from "./support/env";
import { test, expect, signIn, expectMailReady, sharedBar, barAccountButton, openBarAccountMenu } from "./support/fixtures";

/** The old account switcher's button (layout/account-switcher.tsx), wherever it is drawn. */
const SWITCHER = '[data-testid="account-switcher"]';

async function visibleCount(loc: Locator): Promise<number> {
  return (await loc.evaluateAll((els) => els.filter((el) => {
    const r = (el as HTMLElement).getBoundingClientRect();
    const s = getComputedStyle(el as HTMLElement);
    // on screen: a closed drawer keeps its contents off the viewport's edge
    const onScreen = r.right > 0 && r.left < window.innerWidth && r.bottom > 0 && r.top < window.innerHeight;
    return r.width > 0 && r.height > 0 && onScreen && s.visibility !== "hidden" && s.display !== "none";
  }).length));
}

/** Exactly one account control on screen: the suite bar's. */
async function expectOneAccountAvatar(page: Page, where: string): Promise<void> {
  await expect(barAccountButton(page), `the suite bar's account button ${where}`).toBeVisible({ timeout: 30_000 });
  expect(await visibleCount(page.locator(SWITCHER)), `no second account button ${where}`).toBe(0);
  expect(await visibleCount(page.locator(".xs-top-av")), `one suite account button ${where}`).toBe(1);
  expect(await visibleCount(page.getByRole("button", { name: /switch account/i })), `no "Switch account" button ${where}`).toBe(0);
}

async function expectAccountEntries(page: Page): Promise<void> {
  const menu = await openBarAccountMenu(page);
  // the switcher's entries, now in the suite bar's menu (one account here: no others to switch to)
  await expect(menu.getByTestId("add-account")).toBeVisible();
  await expect(menu.getByTestId("manage-accounts")).toBeVisible();
  await expect(menu.getByRole("menuitem", { name: "Settings" })).toBeVisible();
  await expect(menu.getByRole("menuitem", { name: /^sign out/i })).toBeVisible();
  await page.screenshot({ path: test.info().outputPath(`${test.info().project.name}-account-menu.png`) });
  await page.keyboard.press("Escape");
  await expect(menu).toBeHidden();
}

test.describe("phone 390x844", () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test("one account avatar on the mail list and in the reading pane; the account menu is the suite bar's", async ({ page }) => {
    await signIn(page);
    await expectMailReady(page);
    await expectOneAccountAvatar(page, "on the mail list");
    await page.screenshot({ path: test.info().outputPath("phone-list-390x844.png") });

    // the reading pane: a message when the inbox has one, else a new message (the same pane)
    const row = page.locator('[data-tour="email-list"] .xs-row-slot').first();
    const opened = (await row.count()) > 0 ? "message" : "composer";
    if (opened === "message") await row.click();
    else await page.keyboard.press("c");
    test.info().annotations.push({ type: "reading pane", description: opened });
    await expect(page.locator('section[data-pane="reader"]')).toBeVisible({ timeout: 30_000 });
    await expectOneAccountAvatar(page, `with the ${opened} open`);
    await page.screenshot({ path: test.info().outputPath("phone-reader-390x844.png") });

    if (opened === "composer") {
      await page.keyboard.press("Escape");
    } else {
      await page.goBack();
    }
    await expectMailReady(page);
    await expectAccountEntries(page);
  });
});

async function useMountainView(page: Page, on: boolean): Promise<void> {
  await page.goto("/webmail/en/settings/appearance");
  const option = page.getByRole("group", { name: "Interface layout" }).getByRole("button", { name: on ? "Search bar on top" : "Default", exact: true });
  await expect(option).toBeVisible({ timeout: 30_000 });
  await option.click();
  await expect(option).toHaveAttribute("aria-pressed", "true");
}

async function suiteApps(page: Page, on: boolean): Promise<void> {
  const res = await page.request.post(`${XS_E2E_ORIGIN}/__xs-mock/suite-apps?on=${on ? 1 : 0}`);
  expect(res.ok(), `mock control /suite-apps answered ${res.status()}`).toBe(true);
}

/** Tasks as their own app (Settings > Calendar). */
async function tasksApp(page: Page, on: boolean): Promise<void> {
  await page.goto("/webmail/en/settings/calendar");
  const toggle = page.getByText("Tasks as their own app", { exact: true }).locator("xpath=ancestor::*[.//*[@role='switch']][1]").getByRole("switch");
  await expect(toggle).toBeVisible({ timeout: 30_000 });
  if ((await toggle.getAttribute("aria-checked")) !== String(on)) await toggle.click();
  await expect(toggle).toHaveAttribute("aria-checked", String(on));
}

function grid(page: Page): Locator {
  return sharedBar(page).getByRole("button", { name: "All apps" });
}

async function openGrid(page: Page): Promise<Locator> {
  await grid(page).click();
  const panel = page.locator(".xs-switcher");
  await expect(panel).toBeVisible();
  return panel;
}

test.describe("Mountain View 1440x900", () => {
  test.use({ viewport: { width: 1440, height: 900 } });

  test("one menu button, logo, grid and avatar; the grid's extras open from the suite bar", async ({ page }) => {
    await signIn(page);
    await expectMailReady(page);
    await suiteApps(page, true);
    await useMountainView(page, true);
    try {
      await tasksApp(page, true);
      await page.goto("/webmail/en/mail");
      await expectMailReady(page);
      await expect(page.locator("[data-mv-topbar]")).toBeVisible({ timeout: 30_000 });
      await page.waitForTimeout(1_000);
      await page.screenshot({ path: test.info().outputPath("mv-mail-1440x900.png") });

      // one of each, all in the suite bar
      await expectOneAccountAvatar(page, "on Mountain View's mail");
      expect(await visibleCount(page.locator(".xs-top-brand")), "one logo").toBe(1);
      expect(await visibleCount(page.locator("[data-mv-topbar] img, [data-mv-topbar] .xs-wm")), "no logo in MV's bar").toBe(0);
      expect(await visibleCount(page.getByRole("button", { name: /^(collapse sidebar|expand sidebar|toggle menu)$/i })), "one menu button").toBe(1);
      expect(await visibleCount(page.getByRole("button", { name: /^(all apps|apps)$/i })), "one app grid button").toBe(1);
      expect(await visibleCount(page.locator("[data-mv-topbar] [aria-haspopup]")), "nothing in MV's bar opens a grid or an account menu").toBeLessThanOrEqual(1);

      // the extras, after the rule. The shipped policy (policy.json) turns sidebar apps and plugins
      // off, so Tasks is the one extra here and Add app is absent, as it is from the rail; the inline
      // apps, Add app and plugin pages are covered by the unit tests (xs-top-bar.test.tsx)
      const panel = await openGrid(page);
      await expect(panel.locator(".xs-switcher-sep")).toBeVisible();
      const tasks = panel.locator('.xs-switcher-app[data-app="tasks"]');
      await expect(tasks).toBeVisible();
      await expect(panel.locator('.xs-switcher-app[data-app="add-app"]')).toHaveCount(0);
      await expect(panel.locator('.xs-switcher-app[data-app^="app:"], .xs-switcher-app[data-app^="plugin:"]')).toHaveCount(0);
      await page.screenshot({ path: test.info().outputPath("mv-grid-1440x900.png") });
      await tasks.click();
      await expect(page).toHaveURL(/\/tasks(?:[/?#]|$)/, { timeout: 30_000 });
      await expect(sharedBar(page).locator(".xs-top-sect")).toHaveText("Tasks");
      await page.screenshot({ path: test.info().outputPath("mv-tasks-1440x900.png") });
    } finally {
      await tasksApp(page, false).catch(() => {});
      await useMountainView(page, false).catch(() => {});
      await suiteApps(page, false).catch(() => {});
    }
  });
});
