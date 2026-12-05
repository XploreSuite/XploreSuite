// SPDX-License-Identifier: AGPL-3.0-only
//
// XploreSuite e2e: the suite bar (components/xploresuite/xs-top-bar.tsx, the library TopBar).
// - Signed in, the bar is drawn minimal until the session is restored (no grid, no account), then
//   its tools appear at the far end; the brand and the section must not move when they do (the
//   section is compared once the webfonts are in: the wordmark's font swap moves it ~2 px once).
// - With the "Search bar on top" interface layout (Mountain View) the app draws its own bar
//   (MvTopBar, [data-mv-topbar]) in the page; it must sit below the suite bar, not under it.
//   Screens of each surface are kept in the test's output folder.
import type { Page } from "@playwright/test";
import { test, expect, signIn, expectMailReady, sharedBar } from "./support/fixtures";

test.use({ viewport: { width: 1440, height: 900 } });

type Sample = { t: number; brand: number; sect: number; sectText: string; tools: number; fonts: boolean };

test("brand and section stay put while the bar's tools appear after a reload", async ({ page }) => {
  await signIn(page);
  await expectMailReady(page);
  // Samples every frame from the first paint of the reloaded page.
  await page.addInitScript(() => {
    const samples: unknown[] = [];
    (window as unknown as { __xsBarSamples: unknown[] }).__xsBarSamples = samples;
    const t0 = performance.now();
    const tick = () => {
      const bar = document.querySelector('[data-testid="xs-top-bar"]');
      if (bar) {
        const brand = bar.querySelector(".xs-top-brand")?.getBoundingClientRect();
        const sect = bar.querySelector(".xs-top-sect");
        samples.push({
          t: Math.round(performance.now() - t0),
          brand: brand ? Math.round(brand.left) : -1,
          sect: sect && sect.textContent ? Math.round(sect.getBoundingClientRect().left) : -1,
          sectText: sect?.textContent ?? "",
          tools: bar.querySelectorAll(".xs-top-tools > *").length,
          fonts: document.fonts.status === "loaded",
        });
      }
      if (performance.now() - t0 < 15_000) requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  });
  await page.reload();
  await expectMailReady(page);
  await expect(sharedBar(page).locator(".xs-top-av")).toBeVisible();
  const samples = await page.evaluate(() => (window as unknown as { __xsBarSamples: Sample[] }).__xsBarSamples);
  const counts = [...new Set(samples.map((s) => s.tools))];
  test.info().annotations.push({ type: "tools over time", description: counts.join(" -> ") });
  expect(samples.length, "the bar was sampled").toBeGreaterThan(0);
  expect([...new Set(samples.map((s) => s.brand))], "brand left edge").toHaveLength(1);
  // The section is compared once the webfonts are in: the wordmark's font swapping in moves it
  // once, by about 2 px (font-display: swap), which is the font's doing, not the bar's.
  const sects = samples.filter((s) => s.sect >= 0 && s.fonts);
  expect(sects.length, "the section was shown").toBeGreaterThan(0);
  expect([...new Set(sects.map((s) => s.sect))], "section left edge").toHaveLength(1);
  expect([...new Set(sects.map((s) => s.sectText))], "section text").toEqual(["Mail"]);
});

/** The locator stays visible on every check for `ms` (a menu shut under the pointer fails it). */
async function staysOpen(page: Page, what: ReturnType<Page["locator"]>, ms: number): Promise<void> {
  const until = Date.now() + ms;
  while (Date.now() < until) {
    expect(await what.isVisible(), "still open").toBe(true);
    await page.waitForTimeout(100);
  }
}

test("the account menu and the app grid opened while mail is still loading stay open", async ({ page }) => {
  await signIn(page);
  // as soon as the bar has them: the mail list, its focus handling and the rest of the catalog
  // are still on their way
  const account = sharedBar(page).locator(".xs-top-av");
  await expect(account).toBeVisible({ timeout: 30_000 });
  await account.click();
  const menu = page.getByRole("menu", { name: "Account" });
  await expect(menu).toBeVisible();
  await staysOpen(page, menu, 6_000);
  await page.keyboard.press("Escape");
  await expect(menu).toBeHidden();

  await page.reload();
  const grid = sharedBar(page).locator('.xs-top-tools button[aria-haspopup="dialog"]');
  await expect(grid).toBeVisible({ timeout: 30_000 });
  await grid.click();
  const panel = page.locator(".xs-switcher");
  await expect(panel).toBeVisible();
  await staysOpen(page, panel, 6_000);
  await expectMailReady(page);
});

test("the account menu reopens on a click right after Escape, while it is still closing", async ({ page }) => {
  await signIn(page);
  await expectMailReady(page);
  const button = sharedBar(page).locator(".xs-top-av");
  const menu = page.getByRole("menu", { name: "Account" });
  for (const gap of [0, 50]) {
    await button.click();
    await expect(menu).toBeVisible();
    await page.keyboard.press("Escape");
    if (gap) await page.waitForTimeout(gap);
    await button.click();
    await page.waitForTimeout(600);
    expect(await menu.isVisible(), `open again ${gap} ms after Escape`).toBe(true);
    await page.keyboard.press("Escape");
    await expect(menu).toBeHidden();
  }
});

async function useMountainView(page: Page, on: boolean): Promise<void> {
  await page.goto("/webmail/en/settings/appearance");
  const option = page.getByRole("group", { name: "Interface layout" }).getByRole("button", { name: on ? "Search bar on top" : "Default", exact: true });
  await expect(option).toBeVisible({ timeout: 30_000 });
  await option.click();
  await expect(option).toHaveAttribute("aria-pressed", "true");
}

test("Search bar on top: the app's own bar sits below the suite bar", async ({ page }) => {
  await signIn(page);
  await expectMailReady(page);
  await useMountainView(page, true);
  try {
    for (const [name, path] of [
      ["settings", "/webmail/en/settings/appearance"],
      ["mail", "/webmail/en/mail"],
      ["calendar", "/webmail/en/calendar"],
    ] as const) {
      await page.goto(path);
      const bar = sharedBar(page);
      await expect(bar).toHaveCount(1);
      await expect(bar).toBeVisible({ timeout: 30_000 });
      await page.waitForTimeout(1_500);
      await page.screenshot({ path: test.info().outputPath(`mv-${name}-1440x900.png`) });
      const mv = page.locator("[data-mv-topbar]");
      const count = await mv.count();
      test.info().annotations.push({ type: `mv bar on ${name}`, description: String(count) });
      if (count === 0) continue;
      const a = await bar.boundingBox();
      const b = await mv.first().boundingBox();
      expect(a && b).toBeTruthy();
      expect(b!.y, `the app's bar on ${name} starts below the suite bar`).toBeGreaterThanOrEqual(a!.y + a!.height - 1);
    }
  } finally {
    await useMountainView(page, false);
  }
});
