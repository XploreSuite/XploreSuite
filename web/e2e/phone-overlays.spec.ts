// SPDX-License-Identifier: AGPL-3.0-only
//
// XploreSuite e2e: on a phone the full-screen overlays (fixed, inset-0) start below the shared bar.
// The bar is fixed over everything at the top (height --xs-bar-h, html.xs-has-bar), and a fixed
// overlay ignores the body's padding for it, so without app/globals.css xs-below-bar the bar
// covered the overlay's first row (its title and Close). For each overlay a phone can open from
// the mail screen: its top edge is the bar's bottom edge, and its first row takes a tap.
// (The reading pane and composer: mail-phone-compose.spec.ts.)
import type { Locator, Page } from "@playwright/test";
import { test, expect, signIn, expectMailReady, sharedBar } from "./support/fixtures";

test.use({ viewport: { width: 390, height: 844 } });

/** `overlay` starts where the bar ends (to the pixel) and nothing of it is under the bar. */
async function expectBelowBar(page: Page, overlay: Locator, what: string): Promise<void> {
  await expect(overlay, `${what} is open`).toBeVisible({ timeout: 30_000 });
  const bar = await sharedBar(page).evaluate((el) => el.getBoundingClientRect().toJSON());
  const box = await overlay.evaluate((el) => el.getBoundingClientRect().toJSON());
  expect(bar.height, "the shared bar is shown").toBeGreaterThan(0);
  expect(Math.abs(box.top - bar.bottom), `${what} starts at the bar's bottom (${box.top} vs ${bar.bottom})`).toBeLessThanOrEqual(1);
  expect(Math.round(box.bottom), `${what} ends at the viewport's bottom`).toBe(844);
  // Its first row: a tap a few pixels below its top edge lands in it, not on the bar.
  const hit = await overlay.evaluate((el) => {
    const r = el.getBoundingClientRect();
    const top = document.elementFromPoint(r.left + r.width / 2, r.top + 4);
    return { inside: !!top && (top === el || el.contains(top)), on: top ? top.tagName.toLowerCase() : "nothing" };
  });
  expect(hit.inside, `a tap on ${what}'s first row reaches it (it landed on ${hit.on})`).toBe(true);
}

async function openMoreMenuItem(page: Page, item: string): Promise<void> {
  await page.getByRole("button", { name: /^More options/ }).first().click();
  await page.getByRole("menuitem", { name: item }).click();
}

test.describe("full-screen overlays on a phone (390x844)", () => {
  test.beforeEach(async ({ page }) => {
    await signIn(page);
    await expectMailReady(page);
  });

  test("the notification centre starts below the shared bar", async ({ page }) => {
    await openMoreMenuItem(page, "Notifications");
    await expectBelowBar(page, page.getByRole("dialog", { name: "Notifications" }), "the notification centre");
  });

  test("the command palette starts below the shared bar", async ({ page }) => {
    await openMoreMenuItem(page, "Command palette");
    const palette = page.getByRole("dialog", { name: "Command palette" });
    await expect(palette).toBeVisible({ timeout: 30_000 });
    // The palette's backdrop is the fixed layer; the dialog fills it on a phone.
    await expectBelowBar(page, palette.locator(".."), "the command palette");
    const box = await palette.boundingBox();
    const bar = await sharedBar(page).boundingBox();
    expect(box!.y, "the palette's own top is below the bar too").toBeGreaterThanOrEqual(bar!.y + bar!.height - 1);
  });

  test("the full-screen search starts below the shared bar", async ({ page }) => {
    await page.getByRole("button", { name: /^Search mail/ }).first().click();
    // The search field is a combobox (its suggestions); the fixed pane is the one that holds it.
    const search = page.locator(".xs-pane.fixed").filter({ has: page.getByRole("combobox", { name: /^Search mail/ }) }).first();
    await expectBelowBar(page, search, "the full-screen search");
  });
});
