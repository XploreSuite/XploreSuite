// SPDX-License-Identifier: AGPL-3.0-only
//
// XploreSuite e2e: on a phone the reading pane (message or composer) is a fixed overlay over the
// whole viewport. With the shared bar (<xs-bar>, fixed at the top, over everything) it started at
// the viewport's top, so the bar covered the pane's first row: a new message had no Send and no
// Close (both live in the composer's header row on a phone; the footer's Send is desktop-only).
// The pane now starts below the bar. These check that Send and Close are on screen and that a tap
// on them reaches them, not the bar.
import type { Locator, Page } from "@playwright/test";
import { test, expect, signIn, expectMailReady, sharedBar } from "./support/fixtures";

test.use({ viewport: { width: 390, height: 844 } });

/** The element a tap at the centre of `target` lands on is `target` or inside it. */
async function expectTappable(page: Page, target: Locator, what: string): Promise<void> {
  await expect(target, `${what} is shown`).toBeVisible();
  const hit = await target.evaluate((el) => {
    const r = el.getBoundingClientRect();
    const top = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2);
    return { inside: !!top && (top === el || el.contains(top)), top: top ? `${top.tagName.toLowerCase()}.${top.className}` : "nothing" };
  });
  expect(hit.inside, `a tap on ${what} reaches it (it landed on ${hit.top})`).toBe(true);
}

test.describe("mail on a phone (390x844)", () => {
  test("a new message's header, with Send and Close, sits below the shared bar", async ({ page }) => {
    await signIn(page);
    await expectMailReady(page);
    await page.keyboard.press("c");
    const header = page.locator('[data-testid="email-composer"] [data-composer-header]');
    await expect(header).toBeVisible({ timeout: 30_000 });

    const bar = await sharedBar(page).boundingBox();
    const head = await header.boundingBox();
    expect(bar, "the shared bar is shown").not.toBeNull();
    expect(head!.y, "the composer header starts below the shared bar").toBeGreaterThanOrEqual(bar!.y + bar!.height - 1);

    await expectTappable(page, header.locator('[data-testid="composer-send"]').first(), "Send");
    await expectTappable(page, page.locator('[data-testid="email-composer"] [data-testid="composer-close"]').first(), "Close");
    // The pane ends at the viewport's bottom, not a bar's height below it (the footer's tools stay on screen).
    const pane = await page.locator('section[data-pane="reader"]').boundingBox();
    expect(Math.round(pane!.y + pane!.height), "the pane ends at the viewport's bottom").toBeLessThanOrEqual(844);
  });
});
