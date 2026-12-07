// SPDX-License-Identifier: AGPL-3.0-only
//
// XploreSuite e2e: contacts on the seeded emulator (e2e/support/contacts.ts: the Kovalam Spice address
// books, kept by the emulator as the app writes them).
// - the list: all 15 cards, grouped by letter; the address books, groups and directory in the sidebar
// - a contact opens from its row: name, title, email and the photo the server holds
// - a contact made in the form, one edited and one deleted, each still so after a reload (the server
//   kept it); Delete asks first, naming the contact
// - a group: its members, and one removed from it (kept after a reload)
// - search narrows the list as you type (by name or email domain); clearing it brings the list back
// - a phone (390 px): the list fills the window, a contact opens over it and Back returns to the list
// With no page error, console error or request to another host in any of them.
import type { Page } from "@playwright/test";
import { test, expect, openContacts, row, rows, mainPane } from "./support/contacts";

test.use({ viewport: { width: 1440, height: 900 } });

/** A toast, by its title (the same words also go to the screen-reader live region). */
const toast = (page: Page, title: string) => page.getByRole("region", { name: "Notifications" }).getByText(title, { exact: true });

/** Saves the open form and waits for it to close. */
async function save(page: Page): Promise<void> {
  await mainPane(page).getByRole("button", { name: "Save", exact: true }).click();
  await expect(mainPane(page).getByRole("button", { name: "Save", exact: true })).toHaveCount(0);
}

test.describe("desktop", () => {
  test("the list shows every card, and the sidebar its books, groups and directory", async ({ page }) => {
    await openContacts(page);
    await expect(rows(page)).toHaveCount(15);
    const sidebar = page.locator('[data-pane="sidebar"]');
    for (const name of ["Kovalam Spice", "Suppliers", "Personal", "Kitchen team", "Spice suppliers", "Family", "Directory"]) {
      await expect(sidebar.getByText(name, { exact: true })).toBeVisible();
    }
    await expect(page.getByRole("button", { name: /^Possible duplicates/ })).toBeVisible();
  });

  test("a contact opens from its row, with its photo", async ({ page }) => {
    await openContacts(page);
    await row(page, "ct-priya").click();
    await expect(page).toHaveURL(/\/contacts\/ct-priya$/);
    const pane = mainPane(page);
    await expect(pane.getByRole("heading", { name: "Priya Menon", exact: true })).toBeVisible();
    await expect(pane.getByText("Head chef · Kovalam Spice")).toBeVisible();
    await expect(pane.getByRole("link", { name: "priya@kovalamspice.example" }).first()).toBeVisible();
    // The seeded PNG portrait, downloaded through /jmap/download and shown from a blob: URL.
    await expect(pane.locator('img[src^="blob:"]').first()).toBeVisible();
  });

  test("a new contact is saved and kept", async ({ page }) => {
    await openContacts(page);
    // The sidebar's New menu (contact, group, address book).
    await page.locator('[data-pane="sidebar"]').getByRole("button", { name: "New", exact: true }).click();
    await page.getByRole("menuitem", { name: "New contact" }).click();
    const pane = mainPane(page);
    await expect(pane.getByText("New contact", { exact: true }).first()).toBeVisible();
    await pane.getByLabel("First name").fill("Tara");
    await pane.getByLabel("Last name").fill("Joseph");
    await pane.getByRole("textbox", { name: "Email", exact: true }).first().fill("tara@kovalamspice.example");
    await save(page);
    await expect(toast(page, "Contact created")).toBeVisible();
    await expect(rows(page)).toHaveCount(16);
    await expect(rows(page).filter({ hasText: "Tara Joseph" })).toHaveCount(1);

    await page.reload();
    await expect(rows(page).filter({ hasText: "Tara Joseph" })).toHaveCount(1, { timeout: 30_000 });
    await expect(rows(page)).toHaveCount(16);
  });

  test("an edited contact is saved and kept", async ({ page }) => {
    await openContacts(page, "/contacts/ct-kavya");
    const pane = mainPane(page);
    await pane.getByRole("button", { name: "Edit contact" }).click();
    await expect(pane.getByLabel("Last name")).toHaveValue("Raman");
    await pane.getByLabel("Last name").fill("Ramesh");
    await save(page);
    await expect(toast(page, "Contact updated")).toBeVisible();
    await expect(pane.getByRole("heading", { name: "Kavya Ramesh", exact: true })).toBeVisible();
    await expect(row(page, "ct-kavya")).toContainText("Kavya Ramesh");

    await page.reload();
    await expect(mainPane(page).getByRole("heading", { name: "Kavya Ramesh", exact: true })).toBeVisible({ timeout: 30_000 });
  });

  test("Delete asks first, then the contact is gone for good", async ({ page }) => {
    await openContacts(page, "/contacts/ct-leela");
    const pane = mainPane(page);
    await expect(pane.getByRole("heading", { name: "Leela Varma", exact: true })).toBeVisible();
    await pane.getByRole("button", { name: "More actions" }).click();
    await page.getByRole("menuitem", { name: "Delete" }).click();
    const confirm = page.getByRole("alertdialog", { name: "Delete Leela Varma?" });
    await expect(confirm).toBeVisible();
    // Cancel keeps it.
    await confirm.getByRole("button", { name: "Cancel" }).click();
    await expect(confirm).toHaveCount(0);
    await expect(row(page, "ct-leela")).toHaveCount(1);

    await pane.getByRole("button", { name: "More actions" }).click();
    await page.getByRole("menuitem", { name: "Delete" }).click();
    await page.getByRole("alertdialog", { name: "Delete Leela Varma?" }).getByRole("button", { name: "Delete", exact: true }).click();
    await expect(toast(page, "Contact deleted")).toBeVisible();
    await expect(row(page, "ct-leela")).toHaveCount(0);
    await expect(rows(page)).toHaveCount(14);

    await page.reload();
    await expect(rows(page)).toHaveCount(14, { timeout: 30_000 });
    await expect(row(page, "ct-leela")).toHaveCount(0);
  });

  test("a group shows its members, and one removed stays removed", async ({ page }) => {
    await openContacts(page);
    await page.locator('[data-pane="sidebar"]').getByText("Kitchen team", { exact: true }).click();
    const pane = mainPane(page);
    await expect(pane.getByRole("heading", { name: "Kitchen team", exact: true })).toBeVisible();
    await expect(pane.getByText("3 members")).toBeVisible();
    await expect(rows(page)).toHaveCount(3);

    await pane.getByRole("button", { name: "Remove Meera Nambiar from the group" }).click();
    await expect(pane.getByText("2 members")).toBeVisible();
    await expect(pane.getByRole("button", { name: "Remove Meera Nambiar from the group" })).toHaveCount(0);

    await page.reload();
    await page.locator('[data-pane="sidebar"]').getByText("Kitchen team", { exact: true }).click({ timeout: 30_000 });
    await expect(mainPane(page).getByText("2 members")).toBeVisible();
  });

  test("search narrows the list as you type", async ({ page }) => {
    await openContacts(page);
    const search = page.getByPlaceholder("Search contacts...");
    await search.fill("meera");
    await expect(rows(page)).toHaveCount(1);
    await expect(row(page, "ct-meera")).toBeVisible();
    // By email domain too.
    await search.fill("malabarestates");
    await expect(rows(page).filter({ hasText: "Rajesh Pillai" })).toHaveCount(1);
    await expect(rows(page)).toHaveCount(1);
    await search.fill("");
    await expect(rows(page)).toHaveCount(15);
  });
});

test.describe("phone", () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true });

  test("the list fills the window; a contact opens over it and Back returns", async ({ page }) => {
    await openContacts(page);
    const first = rows(page).first();
    const box = await first.boundingBox();
    expect(box, "first row").not.toBeNull();
    // Full width but the theme's row inset (a few px each side), no sidebar beside it.
    expect(Math.round(box!.width)).toBeGreaterThanOrEqual(350);
    expect(box!.x).toBeLessThan(20);
    await expect(page.locator('[data-pane="sidebar"]').getByText("Kitchen team", { exact: true })).toBeHidden();
    await row(page, "ct-priya").scrollIntoViewIfNeeded();
    await row(page, "ct-priya").tap();
    await expect(page).toHaveURL(/\/contacts\/ct-priya$/);
    await expect(page.getByRole("heading", { name: "Priya Menon", exact: true })).toBeVisible();
    await expect(page.getByText("priya@kovalamspice.example").first()).toBeVisible();
    // The list is hidden behind the detail on a phone.
    await expect(row(page, "ct-priya")).toBeHidden();
    await page.getByText("Back to contacts", { exact: true }).tap();
    await expect(row(page, "ct-priya")).toBeVisible();
    await expect(page.getByRole("heading", { name: "Priya Menon", exact: true })).toHaveCount(0);
  });
});
