// SPDX-License-Identifier: AGPL-3.0-only
//
// XploreSuite e2e: in the default layout on a desktop or tablet the mail search lives in the suite
// top bar (the mock), in the bar's search slot (lib/xploresuite/top-bar-search-slot.ts); the list
// header then shows the folder's name and unread count. On a phone the bar has no slot and the
// search stays in the list header (opened from the phone header's search field).
import type { Page } from "@playwright/test";
import { test, expect, signIn, expectMailReady, sharedBar } from "./support/fixtures";

const slot = (page: Page) => page.locator("[data-xs-top-search-slot]");
const barField = (page: Page) => slot(page).locator("[data-search-input]");
const listHeader = (page: Page) => page.locator("[data-mail-list-header]");
const rows = (page: Page) => page.locator('[data-testid="email-list-item"]');
/** The bar under the list naming what a search found ("3 results found", "No results found"). */
const resultCount = (page: Page) => page.getByText(/results? found|conversations? found|^no results found$/i).first();

/** A word to search for that is in the folder: the first row's subject's longest word, else a word nothing matches. */
async function searchTerm(page: Page): Promise<{ term: string; present: boolean }> {
  const first = rows(page).first();
  if (!(await first.isVisible().catch(() => false))) return { term: "xsnomatchqq", present: false };
  const subject = (await first.getAttribute("data-subject")) ?? "";
  const word = subject.split(/[^\p{L}\p{N}]+/u).sort((a, b) => b.length - a.length)[0] ?? "";
  return word.length >= 3 ? { term: word, present: true } : { term: "xsnomatchqq", present: false };
}

async function searchFromBar(page: Page, term: string): Promise<void> {
  const field = barField(page);
  await field.click();
  await field.fill(term);
  await field.press("Enter");
  await expect(resultCount(page), "the search ran and says what it found").toBeVisible({ timeout: 30_000 });
}

for (const viewport of [
  { width: 1440, height: 900 },
  { width: 1024, height: 768 },
]) {
  test.describe(`mail search in the top bar (${viewport.width}x${viewport.height})`, () => {
    test.use({ viewport });

    test.beforeEach(async ({ page }) => {
      await signIn(page);
      await expectMailReady(page);
      await expect(barField(page), "the search field is in the bar's slot").toBeVisible({ timeout: 30_000 });
    });

    test("the field is in the bar and the list header names the folder", async ({ page }) => {
      expect(await sharedBar(page).locator("[data-search-input]").count(), "one search field, in the bar").toBe(1);
      expect(await page.locator("[data-search-input]").count(), "no second field in the list").toBe(1);
      await expect(listHeader(page)).toBeVisible();
      await expect(listHeader(page).getByRole("heading", { level: 2 })).toHaveText(/inbox/i);
      // Select-all and the folder's actions stay in the list header.
      await expect(listHeader(page).getByRole("button", { name: /select all/i })).toBeVisible();
      await expect(listHeader(page).getByRole("button", { name: /^filters$/i })).toBeVisible();
    });

    test("typing in the bar and pressing Enter shows the results", async ({ page }) => {
      const { term, present } = await searchTerm(page);
      await searchFromBar(page, term);
      if (present) {
        await expect(rows(page).first()).toBeVisible();
      } else {
        await expect(resultCount(page)).toHaveText(/no results found/i);
      }
      await expect(barField(page)).toHaveValue(term);
    });

    test("the filter panel opens from the bar, under the field", async ({ page }) => {
      await slot(page).getByRole("button", { name: /^filters$/i }).click();
      const panel = page.locator("[data-mv-filter-panel]");
      await expect(panel).toBeVisible();
      const field = (await barField(page).boundingBox())!;
      const box = (await panel.boundingBox())!;
      expect(box.y, "the panel drops from the bar field").toBeGreaterThanOrEqual(field.y + field.height - 1);
      expect(box.y, "directly under it, not down in the list").toBeLessThan(field.y + field.height + 40);
      // The list header's own filter button closes it again.
      await listHeader(page).getByRole("button", { name: /^filters$/i }).click();
      await expect(panel).toBeHidden();
    });

    test("/ focuses the bar field", async ({ page }) => {
      await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
      await expect(barField(page)).not.toBeFocused();
      await page.keyboard.press("/");
      await expect(barField(page)).toBeFocused();
    });

    test("clearing the bar field leaves the search", async ({ page }) => {
      const { term } = await searchTerm(page);
      await searchFromBar(page, term);
      await slot(page).getByRole("button", { name: /^clear search$/i }).click();
      await expect(barField(page)).toHaveValue("");
      await expect(resultCount(page)).toBeHidden();
    });

    // The search is held in the app, not the address: opening a result and going back to the list
    // (the reader's own back, where the layout shows one, then the browser's back) keeps it.
    test("opening a result and going back keeps the search in the bar", async ({ page }) => {
      const { term, present } = await searchTerm(page);
      test.skip(!present, "the account's inbox has no mail to search for");
      await searchFromBar(page, term);
      const opened = /\/mail\/(message|thread)\//;

      await rows(page).first().click();
      await expect(page, "the result opened").toHaveURL(opened, { timeout: 30_000 });
      const readerBack = page.getByRole("button", { name: /^back to list$/i }).first();
      if (await readerBack.isVisible().catch(() => false)) {
        await readerBack.click();
        await expect(barField(page)).toHaveValue(term);
        await expect(resultCount(page)).toBeVisible();
        await rows(page).first().click();
        await expect(page).toHaveURL(opened, { timeout: 30_000 });
      }

      await page.goBack();
      await expect(page, "back closed the message").not.toHaveURL(opened);
      await expect(barField(page), "the query is still in the bar").toHaveValue(term);
      await expect(resultCount(page), "the results still show").toBeVisible();
      await expect(rows(page).first()).toBeVisible();
    });

    // Today (clearSearchOnFolderChange off, the default) a search stays applied across a folder
    // switch and runs again in the new folder (#553); the list header names the new folder.
    test("switching folder keeps the search and runs it there", async ({ page }) => {
      const { term } = await searchTerm(page);
      await searchFromBar(page, term);
      await page.locator('[data-testid="folder-row"]').filter({ hasText: /^\s*sent\b/i }).first().click();
      await expect(listHeader(page).getByRole("heading", { level: 2 })).toHaveText(/sent/i);
      await expect(barField(page), "the query stays in the bar").toHaveValue(term);
      await expect(resultCount(page), "the search runs in the new folder").toBeVisible({ timeout: 30_000 });
    });
  });
}

test.describe("mail search on a phone (390x844)", () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test("the bar has no search slot and the search opens in the list header", async ({ page }) => {
    await signIn(page);
    await expectMailReady(page);
    await expect(sharedBar(page)).toBeVisible();
    expect(await slot(page).count(), "no search slot in the bar on a phone").toBe(0);
    expect(await listHeader(page).count(), "no folder header: the phone's header names the folder").toBe(0);
    await page.locator("[data-mobile-mail-search]").click();
    const field = page.locator("[data-search-input]");
    await expect(field).toBeVisible();
    await expect(field).toBeFocused();
    expect(await field.evaluate((el) => !!el.closest('[data-testid="xs-top-bar"]')), "the field is not in the bar").toBe(false);
  });
});
