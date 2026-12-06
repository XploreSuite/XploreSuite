// SPDX-License-Identifier: AGPL-3.0-only
//
// XploreSuite e2e: Tasks on the seeded emulator (e2e/support/calendar.ts: the Kovalam Spice task list
// around 11:30 IST on Saturday 5 Dec 2026; two tasks overdue, one done).
// - quick add: a title and Enter adds the task to the list
// - done: the check marks it complete, its title struck through
// - the Overdue filter: its count, the tasks it lists, one fewer once one of them is done
// - the task editor: a task opened from the list, renamed and saved
// Each change still so after a reload (the server kept it). With no page error, console error or
// request to another host.
import type { Page } from "@playwright/test";
import { test, expect, openCalendar } from "./support/calendar";

test.use({ viewport: { width: 1440, height: 900 } });

const row = (page: Page, title: string) => page.locator("[data-task-id]").filter({ hasText: title });
const filters = (page: Page) => page.getByTestId("tasks-sidebar-filters");
const overdueCount = (page: Page) => filters(page).locator('.xs-sidenav-item[data-id="overdue"] .xs-sidenav-count');

async function openTasks(page: Page): Promise<void> {
  await openCalendar(page, "/tasks");
  await expect(row(page, "Renew FSSAI licence")).toBeVisible({ timeout: 30_000 });
}

test("quick add, then done: the task is added and struck through", async ({ page }) => {
  await openTasks(page);

  const quick = page.getByRole("textbox", { name: "Add a task…" });
  await quick.fill("Order banana leaves");
  await quick.press("Enter");
  await expect(quick).toHaveValue("");
  await expect(row(page, "Order banana leaves")).toBeVisible();

  await row(page, "Order banana leaves").getByRole("button", { name: "Mark as complete" }).click();
  const title = row(page, "Order banana leaves").locator('[data-slot="task-title"]');
  await expect(title).toHaveAttribute("data-done", "");
  await expect(title).toHaveCSS("text-decoration-line", "line-through");
  await expect(row(page, "Order banana leaves").getByRole("button", { name: "Mark as incomplete" })).toBeVisible();

  await page.reload();
  await expect(row(page, "Order banana leaves").locator('[data-slot="task-title"]')).toHaveAttribute("data-done", "", { timeout: 30_000 });
});

test("the Overdue filter counts and lists the overdue tasks, one fewer once one is done", async ({ page }) => {
  await openTasks(page);
  await expect(overdueCount(page)).toHaveText("2");

  await filters(page).locator('.xs-sidenav-item[data-id="overdue"]').click();
  await expect(page.locator("[data-task-id]")).toHaveCount(2);
  await expect(row(page, "Renew FSSAI licence")).toBeVisible();
  await expect(row(page, "Order vacuum sealer bags")).toBeVisible();

  await row(page, "Order vacuum sealer bags").getByRole("button", { name: "Mark as complete" }).click();
  await expect(overdueCount(page)).toHaveText("1");
  await expect(row(page, "Order vacuum sealer bags")).toHaveCount(0);

  await page.reload();
  await expect(overdueCount(page)).toHaveText("1", { timeout: 30_000 });
});

test("the task editor opens from the list and saves", async ({ page }) => {
  await openTasks(page);

  await row(page, "Pick photos for the website").locator(".xs-task-main").click();
  const editor = page.getByRole("dialog", { name: "Edit task" });
  await expect(editor).toBeVisible();
  const title = editor.getByRole("textbox", { name: "Task title" });
  await expect(title).toHaveValue("Pick photos for the website");
  await title.fill("Pick photos for the website and the menu");
  await editor.getByRole("button", { name: "Save", exact: true }).click();
  await expect(editor).toBeHidden();
  await expect(row(page, "Pick photos for the website and the menu")).toBeVisible();

  await page.reload();
  await expect(row(page, "Pick photos for the website and the menu")).toBeVisible({ timeout: 30_000 });
});
