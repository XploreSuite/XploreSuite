// SPDX-License-Identifier: AGPL-3.0-only
//
// XploreSuite e2e: what the calendar and tasks specs share. Each test seeds the emulator's calendar
// (POST /__xs-mock/calendar?now=..., e2e/support/mock-calendar.ts: a week of events and a task list in
// the design mock's Kovalam Spice world) around one fixed clock, sets the browser's clock to the same
// instant, signs in and opens a calendar route. The emulator keeps what the app writes
// (CalendarEvent/set) until the next reset, which the `mock` fixture does before every test.
//
// The clock: 11:30 IST on Saturday 5 December 2026 (the calendar screens of ui-real-shots.mjs use the
// same day). The seeded week runs Monday 30 November to Sunday 6 December; Wednesday is its middle.
//
// On top of the shared guards (no page error, no foreign request): no console error in any test
// (but the 404 that says the server has no organisation appearance, the 404s of an absent office
// bundle under /office/, and the trace recorder's blocked script in a sandboxed srcdoc frame).
import type { Page } from "@playwright/test";
import { XS_E2E_ORIGIN } from "./env";
import { test as base, expect, signIn } from "./fixtures";

/** ORG_APPEARANCE_PATH of lib/xploresuite/org-appearance.ts (whose "@/" imports the e2e loader need not resolve). */
const ORG_APPEARANCE_PATH = "/api/xploresuite/appearance";

/** 11:30 IST on Saturday 5 Dec 2026. */
export const SEED_NOW = Date.parse("2026-12-05T06:00:00Z");

/** The IST date `days` from the clock's day, as YYYY-MM-DD (the keys the grids carry). */
export function day(days: number): string {
  const now = new Date(SEED_NOW + 5.5 * 3600_000);
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + days)).toISOString().slice(0, 10);
}

export const TODAY = day(0); // Saturday
export const THURSDAY = day(-2);
export const FRIDAY = day(-1); // the Team lunch invitation
export const SUNDAY = day(1);

export const test = base.extend<{ consoleErrors: void }>({
  consoleErrors: [
    async ({ page }, provide) => {
      const errors: string[] = [];
      page.on("console", (message) => {
        if (message.type() !== "error") return;
        const where = message.location().url;
        // The contract's "no organisation appearance" (lib/xploresuite/org-appearance.ts): a 404 the
        // browser logs by itself, as against a server without that endpoint.
        if (where.endsWith(ORG_APPEARANCE_PATH) && message.text().includes("status of 404")) return;
        // The e2e bundle carries no office bundle: Files warms the editor and fetches its blank
        // documents (components/xploresuite/office), and reads their 404 as "no office" by design.
        if (where.startsWith(`${XS_E2E_ORIGIN}/office/`) && message.text().includes("status of 404")) return;
        // Playwright's trace recorder reaching into a frame that runs no script (the .eml preview's
        // sandbox="" body): Chromium logs the block. Without the trace (--trace off) none is logged.
        if (message.text().startsWith("Blocked script execution in 'about:srcdoc' because the document's frame is sandboxed")) return;
        errors.push(where ? `${message.text()} (${where.replace(/[?#].*$/, "")})` : message.text());
      });
      await provide();
      expect(errors, "console errors").toEqual([]);
    },
    { auto: true },
  ],
});

export { expect };

/**
 * Seeds the calendar around SEED_NOW, sets the browser's clock to it, signs in and opens `path`
 * under the home mount (e.g. "/calendar/week/2026-12-05", "/tasks").
 */
export async function openCalendar(page: Page, path: string): Promise<void> {
  const res = await page.request.post(`${XS_E2E_ORIGIN}/__xs-mock/calendar?now=${SEED_NOW}`);
  expect(res.ok(), `mock control /calendar answered ${res.status()}`).toBe(true);
  await page.clock.install({ time: SEED_NOW });
  await signIn(page);
  await page.goto(`/webmail${path}`);
}

/** A time grid's day column (week and day view). */
export const column = (page: Page, key: string) => page.locator(`[data-time-column="${key}"]`);

/** Event tiles in the time grids and their all-day rows, by text. */
export const gridEvent = (page: Page, title: string | RegExp) =>
  page.locator("[data-time-column] [data-event-id], [data-testid=all-day-grid] [data-event-id]").filter({ hasText: title });

/** An event's card (the popover next to its tile), named by its title. */
export const eventCard = (page: Page, title: string) => page.getByRole("dialog", { name: title, exact: true });
