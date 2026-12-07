// SPDX-License-Identifier: AGPL-3.0-only
//
// XploreSuite e2e: Files on the seeded emulator (e2e/support/files.ts: the Kovalam Spice drive, kept
// by the emulator as the app writes it).
// - the root: its folders and files, the shared folder marked; a folder opens with a double-click
//   and the breadcrumb leads back
// - a file uploaded into a folder, still there after a reload, and its bytes come back in the preview
// - a file renamed and one moved to another folder, each still so after a reload
// - a file deleted goes to the Trash (and out of its folder), still so after a reload
// - previews: a picture, a saved e-mail (its body in the sandboxed frame), a PDF (the dialog; headless
//   Chromium draws no PDF viewer)
// - a phone (390 px): the list fills the window, a folder opens and a picture previews over it
// With no page error, console error or request to another host in any of them.
import { test, expect, openFiles, filesPath, item, items, toast, itemAction } from "./support/files";

test.use({ viewport: { width: 1440, height: 900 } });

const preview = (page: import("@playwright/test").Page, name: string) => page.getByRole("dialog", { name, exact: true });

test.describe("desktop", () => {
  test("the root lists the drive; a folder opens and the breadcrumb leads back", async ({ page }) => {
    await openFiles(page);
    for (const name of ["Menus", "Invoices", "Kitchen", "Archive", "Opening hours.txt", "Reservations December.csv", "Welcome deck.pptx"]) {
      await expect(item(page, name).first()).toBeVisible();
    }
    await expect(items(page)).toHaveCount(7);
    await item(page, "Menus").first().dblclick();
    await expect(item(page, "Tasting menu.pdf").first()).toBeVisible();
    await expect(items(page)).toHaveCount(3);
    await page.getByRole("button", { name: "My files", exact: true }).first().click();
    await expect(item(page, "Opening hours.txt").first()).toBeVisible();
  });

  test("an uploaded file is kept and previews with its own bytes", async ({ page }) => {
    await openFiles(page, filesPath("Kitchen"));
    await expect(items(page)).toHaveCount(3);
    await page.locator('input[type="file"]:not([webkitdirectory])').first().setInputFiles({
      name: "Shopping list.txt", mimeType: "text/plain", buffer: Buffer.from("Coconuts: 40\nCurry leaves: 2 bunches\n"),
    });
    await expect(toast(page, "1 file uploaded")).toBeVisible({ timeout: 30_000 });
    await expect(item(page, "Shopping list.txt").first()).toBeVisible();

    await page.reload();
    await expect(item(page, "Shopping list.txt").first()).toBeVisible({ timeout: 30_000 });
    await expect(items(page)).toHaveCount(4);
    await item(page, "Shopping list.txt").first().dblclick();
    await expect(preview(page, "Shopping list.txt").getByText("Curry leaves: 2 bunches")).toBeVisible();
  });

  test("a renamed file keeps its new name", async ({ page }) => {
    await openFiles(page);
    await itemAction(page, "Opening hours.txt", "Rename");
    const dialog = page.getByRole("dialog", { name: "Rename" });
    await dialog.getByRole("textbox").fill("Timings.txt");
    await dialog.getByRole("button", { name: "Save", exact: true }).click();
    await expect(toast(page, "Renamed")).toBeVisible();
    await expect(item(page, "Timings.txt").first()).toBeVisible();
    await expect(item(page, "Opening hours.txt")).toHaveCount(0);

    await page.reload();
    await expect(item(page, "Timings.txt").first()).toBeVisible({ timeout: 30_000 });
    await expect(item(page, "Opening hours.txt")).toHaveCount(0);
  });

  test("a moved file leaves its folder and lands in the other", async ({ page }) => {
    await openFiles(page);
    await itemAction(page, "Reservations December.csv", "Move to…");
    const dialog = page.getByRole("dialog", { name: "Move to" });
    await dialog.getByText("Kitchen", { exact: true }).first().click();
    await dialog.getByRole("button", { name: "Move here", exact: true }).click();
    await expect(toast(page, "1 item moved")).toBeVisible();
    await expect(item(page, "Reservations December.csv")).toHaveCount(0);

    await page.goto(`/webmail${filesPath("Kitchen")}`);
    await expect(item(page, "Reservations December.csv").first()).toBeVisible({ timeout: 30_000 });
    await page.goto("/webmail/files");
    await expect(item(page, "Menus").first()).toBeVisible({ timeout: 30_000 });
    await expect(item(page, "Reservations December.csv")).toHaveCount(0);
  });

  test("a deleted file goes to the Trash", async ({ page }) => {
    await openFiles(page, filesPath("Menus"));
    await itemAction(page, "Winter menu 2026.docx", "Delete");
    await expect(toast(page, "Moved to trash")).toBeVisible();
    await expect(item(page, "Winter menu 2026.docx")).toHaveCount(0);

    await page.reload();
    await expect(item(page, "Tasting menu.pdf").first()).toBeVisible({ timeout: 30_000 });
    await expect(item(page, "Winter menu 2026.docx")).toHaveCount(0);
    await page.locator('[data-pane="sidebar"]').getByText("Trash", { exact: true }).click();
    await expect(item(page, "Winter menu 2026.docx").first()).toBeVisible({ timeout: 30_000 });
  });

  test("previews a picture, a saved e-mail and a PDF", async ({ page }) => {
    await openFiles(page, filesPath("Menus", "Dish photos"));
    await item(page, "Fish moilee.png").first().dblclick();
    const image = preview(page, "Fish moilee.png");
    await expect(image.locator("img").first()).toBeVisible();
    expect(await image.locator("img").first().evaluate((img: HTMLImageElement) => img.naturalWidth)).toBe(480);
    await page.keyboard.press("Escape");
    await expect(image).toHaveCount(0);

    await page.goto(`/webmail${filesPath("Invoices")}`);
    await item(page, "Quote from Malabar Estates.eml").first().dblclick();
    const eml = preview(page, "Quote from Malabar Estates.eml");
    await expect(eml.getByText("Quote: 500 kg green cardamom, 8 mm bold")).toBeVisible();
    await expect(eml.frameLocator("iframe").first().getByText("Namaskaram Anitha,")).toBeVisible();
    await page.keyboard.press("Escape");

    await page.goto(`/webmail${filesPath("Menus")}`);
    await item(page, "Tasting menu.pdf").first().dblclick();
    await expect(preview(page, "Tasting menu.pdf")).toBeVisible();
  });
});

test.describe("phone", () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true });

  test("the list fills the window; a folder opens and a picture previews over it", async ({ page }) => {
    await openFiles(page);
    const box = await item(page, "Menus").first().boundingBox();
    expect(box, "Menus row").not.toBeNull();
    expect(Math.round(box!.width)).toBeGreaterThanOrEqual(350);
    await item(page, "Menus").first().tap();
    await expect(item(page, "Dish photos").first()).toBeVisible();
    await item(page, "Dish photos").first().tap();
    await item(page, "Fish moilee.png").first().tap();
    const image = preview(page, "Fish moilee.png");
    await expect(image.locator("img").first()).toBeVisible();
    const shot = await image.boundingBox();
    expect(Math.round(shot!.width)).toBe(390);
  });
});
