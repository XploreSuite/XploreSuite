// SPDX-License-Identifier: AGPL-3.0-only
//
// XploreSuite e2e: the calendar on the seeded emulator (e2e/support/calendar.ts: a week of events
// around 11:30 IST on Saturday 5 Dec 2026, kept by the emulator as the app writes it).
// - the views: week, day, month and agenda from the view menu; Today, Previous and Next
// - an event made with the quick editor (a click on an empty hour) and one in the full editor,
//   edited and deleted, each still so after a reload (the server kept it)
// - a recurring event (the kitchen briefing, Monday to Saturday): "This event only" changes one
//   day, "All events" the series, through the recurrence-scope dialog
// - an event's card: a click opens it, Escape closes it and gives the focus back to the tile;
//   answering the Team lunch invitation marks Accept pressed and my line in the participant list
// - the editor's overlap notice (Supplier tasting overlaps GST filing review)
// - a phone (390 px): the view pills 44 px tall, the create button opens the editor, an event opens
//   over the whole window below the suite bar
// With no page error, console error or request to another host in any of them.
import type { Page } from "@playwright/test";
import { sharedBar } from "./support/fixtures";
import { test, expect, openCalendar, column, gridEvent, eventCard, TODAY, THURSDAY, FRIDAY, SUNDAY, day } from "./support/calendar";

test.use({ viewport: { width: 1440, height: 900 } });

const MONDAY = day(-5);

async function openWeek(page: Page, date = TODAY): Promise<void> {
  await openCalendar(page, `/calendar/week/${date}`);
  await expect(gridEvent(page, "Kitchen briefing").first()).toBeVisible({ timeout: 30_000 });
}

async function pickView(page: Page, view: "Month" | "Week" | "Day" | "Agenda"): Promise<void> {
  await page.getByTestId("calendar-view-menu").click();
  await page.getByRole("menuitemradio", { name: new RegExp(`^${view}`) }).click();
  await expect(page.getByTestId("calendar-view-menu")).toHaveAccessibleName(`Change view, currently ${view}`);
}

/** Opens the card of the event `title` in the day column `key` (the first such tile). */
async function openCard(page: Page, key: string, title: string) {
  const tile = column(page, key).locator("[data-event-id]").filter({ hasText: title }).first();
  await tile.click();
  const card = eventCard(page, title);
  await expect(card).toBeVisible();
  return { tile, card };
}

/** The editor (event-panel), as opened by the card's Edit. */
async function editFromCard(page: Page, key: string, title: string) {
  const { card } = await openCard(page, key, title);
  await card.getByRole("button", { name: "Edit event" }).click();
  const editor = page.getByRole("dialog", { name: "Edit event" });
  await expect(editor).toBeVisible();
  return editor;
}

test.describe("desktop", () => {
  test("switches between week, day, month and agenda, and moves with Today, Previous and Next", async ({ page }) => {
    await openWeek(page);
    await expect(column(page, MONDAY)).toBeInViewport();
    await expect(column(page, SUNDAY)).toBeInViewport();

    await page.getByRole("button", { name: "Next", exact: true }).click();
    await expect(column(page, day(2))).toBeInViewport(); // Monday 7 Dec
    await expect(column(page, MONDAY)).not.toBeInViewport();
    await page.getByRole("button", { name: "Previous", exact: true }).click();
    await page.getByRole("button", { name: "Previous", exact: true }).click();
    await expect(column(page, day(-12))).toBeInViewport(); // Monday 23 Nov
    await page.getByRole("button", { name: "Today", exact: true }).click();
    await expect(column(page, TODAY)).toBeInViewport();
    await expect(column(page, day(-12))).not.toBeInViewport();

    await pickView(page, "Day");
    await expect(column(page, TODAY)).toBeInViewport();
    await expect(gridEvent(page, "Supplier tasting: Malabar Estates")).toBeVisible();
    await page.getByRole("button", { name: "Next", exact: true }).click();
    await expect(column(page, SUNDAY)).toBeInViewport();
    await expect(page.locator("[data-event-id]").filter({ hasText: "Amma's birthday" }).first()).toBeVisible(); // the day's all-day row
    await page.getByRole("button", { name: "Today", exact: true }).click();
    await expect(column(page, TODAY)).toBeInViewport();

    await pickView(page, "Month");
    await expect(page.locator(`[data-month-day="${TODAY}"]`)).toBeVisible();
    await expect(page.locator(`[data-month-day="${FRIDAY}"] [data-event-id]`).filter({ hasText: "Team lunch" })).toBeVisible();
    await page.getByRole("button", { name: "Next", exact: true }).click();
    await expect(page.locator(`[data-month-day="2027-01-15"]`)).toBeVisible();
    await page.getByRole("button", { name: "Today", exact: true }).click();
    await expect(page.locator(`[data-month-day="${TODAY}"]`)).toBeVisible();

    await pickView(page, "Agenda");
    const today = page.locator(`[data-agenda-day="${TODAY}"]`);
    await expect(today).toBeVisible();
    await expect(today).toContainText("GST filing review");

    await pickView(page, "Week");
    await expect(column(page, TODAY)).toBeInViewport();
  });

  test("makes an event with the quick editor, and one in the full editor that is edited and deleted", async ({ page }) => {
    await openWeek(page);

    // Quick: a click on Sunday's empty 10:00, a title, Enter.
    await page.locator(`[data-slot="${SUNDAY}T10"]`).click();
    const quick = page.getByRole("dialog", { name: "Quick create event" });
    await expect(quick).toBeVisible();
    await quick.getByRole("textbox", { name: "Title" }).fill("Pepper sorting");
    await quick.getByRole("textbox", { name: "Title" }).press("Enter");
    await expect(quick).toBeHidden();
    await expect(column(page, SUNDAY).locator("[data-event-id]").filter({ hasText: "Pepper sorting" })).toBeVisible();

    // Full editor: the toolbar's Create event, a title, Save.
    await page.getByRole("button", { name: "Create event" }).first().click();
    const create = page.getByRole("dialog", { name: "Create event" });
    await expect(create).toBeVisible();
    await create.getByRole("textbox", { name: "Title" }).fill("Cardamom grading");
    await create.getByRole("button", { name: "Save", exact: true }).click();
    await expect(create).toBeHidden();
    await expect(gridEvent(page, "Cardamom grading")).toBeVisible();

    // The server kept both.
    await page.reload();
    await expect(column(page, SUNDAY).locator("[data-event-id]").filter({ hasText: "Pepper sorting" })).toBeVisible({ timeout: 30_000 });
    await expect(gridEvent(page, "Cardamom grading")).toBeVisible();

    // Edit: its card's Edit, a new title, Save.
    const key = await gridEvent(page, "Cardamom grading").first().evaluate((el) => el.closest("[data-time-column]")?.getAttribute("data-time-column") ?? "");
    const editor = await editFromCard(page, key, "Cardamom grading");
    await editor.getByRole("textbox", { name: "Title" }).fill("Cardamom grading, 8 mm");
    await editor.getByRole("button", { name: "Save", exact: true }).click();
    await expect(editor).toBeHidden();
    await expect(gridEvent(page, "Cardamom grading, 8 mm")).toBeVisible();

    // Delete: its card's Delete, confirmed.
    const { card } = await openCard(page, key, "Cardamom grading, 8 mm");
    await card.getByRole("button", { name: "Delete event" }).click();
    const confirm = page.getByRole("alertdialog", { name: "Delete event?" }).or(page.getByRole("dialog", { name: "Delete event?" }));
    await expect(confirm).toBeVisible();
    await confirm.getByRole("button", { name: "Delete", exact: true }).click();
    await expect(gridEvent(page, "Cardamom grading")).toHaveCount(0);

    await page.reload();
    await expect(gridEvent(page, "Kitchen briefing").first()).toBeVisible({ timeout: 30_000 });
    await expect(gridEvent(page, "Cardamom grading")).toHaveCount(0);
    await expect(column(page, SUNDAY).locator("[data-event-id]").filter({ hasText: "Pepper sorting" })).toBeVisible();
  });

  test("edits one occurrence of a recurring event, then the whole series", async ({ page }) => {
    await openWeek(page);
    const briefing = (key: string) => column(page, key).locator("[data-event-id]").filter({ hasText: /briefing/ });
    await expect(briefing(THURSDAY)).toContainText("Kitchen briefing");

    // This event only: Thursday's.
    let editor = await editFromCard(page, THURSDAY, "Kitchen briefing");
    await editor.getByRole("textbox", { name: "Title" }).fill("Kitchen briefing (late)");
    await editor.getByRole("button", { name: "Save", exact: true }).click();
    let scope = page.getByRole("dialog", { name: "Edit recurring event" });
    await expect(scope).toBeVisible();
    await scope.getByRole("radio", { name: "This event only" }).check();
    await scope.getByRole("button", { name: "Save", exact: true }).click();
    await expect(scope).toBeHidden();
    await expect(briefing(THURSDAY)).toContainText("Kitchen briefing (late)");
    await expect(briefing(FRIDAY)).toContainText("Kitchen briefing");
    await expect(briefing(FRIDAY)).not.toContainText("(late)");

    // All events: from Friday's.
    editor = await editFromCard(page, FRIDAY, "Kitchen briefing");
    await editor.getByRole("textbox", { name: "Title" }).fill("Morning briefing");
    await editor.getByRole("button", { name: "Save", exact: true }).click();
    scope = page.getByRole("dialog", { name: "Edit recurring event" });
    await expect(scope).toBeVisible();
    await scope.getByRole("radio", { name: "All events" }).check();
    await scope.getByRole("button", { name: "Save", exact: true }).click();
    await expect(scope).toBeHidden();
    for (const key of [MONDAY, day(-4), day(-3), FRIDAY, TODAY]) {
      await expect(briefing(key), `the briefing on ${key}`).toContainText("Morning briefing");
    }

    // The server kept the series' new title.
    await page.reload();
    await expect(briefing(MONDAY)).toContainText("Morning briefing", { timeout: 30_000 });
  });

  test("an event's card opens on a click and closes on Escape, and the invitation is answered from it", async ({ page }) => {
    await openWeek(page);

    const { tile, card } = await openCard(page, TODAY, "GST filing review");
    await page.keyboard.press("Escape");
    await expect(card).toBeHidden();
    await expect(tile).toBeFocused();

    // Team lunch: an invitation awaiting my answer.
    let lunch = await openCard(page, FRIDAY, "Team lunch");
    const me = (c: typeof lunch.card) => c.locator('div:has(> [title="admin@example.test"])');
    await expect(me(lunch.card)).toContainText("Not answered yet");
    for (const answer of ["Accept", "Maybe", "Decline"]) {
      await expect(lunch.card.getByRole("button", { name: answer, exact: true })).toHaveAttribute("aria-pressed", "false");
    }
    await lunch.card.getByRole("button", { name: "Accept", exact: true }).click();
    await expect(lunch.card).toBeHidden();

    lunch = await openCard(page, FRIDAY, "Team lunch");
    await expect(lunch.card.getByRole("button", { name: "Accept", exact: true })).toHaveAttribute("aria-pressed", "true");
    await expect(lunch.card.getByRole("button", { name: "Maybe", exact: true })).toHaveAttribute("aria-pressed", "false");
    await expect(me(lunch.card)).toContainText("Accepted");
    await page.keyboard.press("Escape");

    // The server kept the answer.
    await page.reload();
    await expect(gridEvent(page, "Team lunch")).toBeVisible({ timeout: 30_000 });
    lunch = await openCard(page, FRIDAY, "Team lunch");
    await expect(lunch.card.getByRole("button", { name: "Accept", exact: true })).toHaveAttribute("aria-pressed", "true");
  });

  test("the editor names the event that overlaps", async ({ page }) => {
    await openWeek(page);
    const editor = await editFromCard(page, TODAY, "Supplier tasting: Malabar Estates");
    await expect(editor.getByTestId("event-conflict-warnings")).toContainText("Overlaps with GST filing review");
  });
});

test.describe("phone", () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true });

  test("view pills, the create button and an event over the window below the bar", async ({ page }) => {
    await openCalendar(page, `/calendar/day/${FRIDAY}`);
    await expect(gridEvent(page, "Team lunch")).toBeVisible({ timeout: 30_000 });

    const pills = page.getByRole("radiogroup", { name: /^Change view, currently/ }).getByRole("radio");
    expect(await pills.count()).toBeGreaterThanOrEqual(4);
    for (const box of await pills.evaluateAll((els) => els.map((el) => el.getBoundingClientRect().height))) {
      expect.soft(Math.round(box), "a view pill's height").toBe(44);
    }

    // The create button (bottom right) opens the editor.
    await page.locator(".xs-fab").click();
    const create = page.getByRole("dialog", { name: "Create event" });
    await expect(create).toBeVisible();
    await create.getByRole("button", { name: "Close" }).first().click();
    await expect(create).toBeHidden();

    // An event opens over the whole window, below the suite bar.
    await gridEvent(page, "Team lunch").click();
    const sheet = page.getByRole("dialog", { name: "Team lunch" });
    await expect(sheet).toBeVisible();
    const bar = await sharedBar(page).boundingBox();
    const box = await sheet.boundingBox();
    expect(bar).not.toBeNull();
    expect(box).not.toBeNull();
    expect(Math.round(box!.x)).toBe(0);
    expect(Math.round(box!.width)).toBe(390);
    expect(Math.abs(box!.y - (bar!.y + bar!.height))).toBeLessThanOrEqual(1);
    expect(Math.abs(box!.y + box!.height - 844)).toBeLessThanOrEqual(1);
  });
});
