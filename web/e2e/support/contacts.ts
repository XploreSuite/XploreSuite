// SPDX-License-Identifier: AGPL-3.0-only
//
// XploreSuite e2e: what the contacts spec needs. Each test seeds the emulator's contacts
// (POST /__xs-mock/contacts, e2e/support/mock-contacts.ts: three address books of the Kovalam Spice
// world, people with and without a photo, three groups, a duplicate pair and a directory), signs in
// and opens a contacts route. The emulator keeps what the app writes (ContactCard/set) until the next
// reset, which the `mock` fixture does before every test.
//
// The same guards as the calendar specs (e2e/support/calendar.ts): no page error, no foreign request
// and no console error but the 404 that says the server has no organisation appearance.
import type { Page } from "@playwright/test";
import { XS_E2E_ORIGIN } from "./env";
import { signIn } from "./fixtures";
import { test, expect } from "./calendar";

export { test, expect };

/** Seeds the contacts, signs in and opens `path` under the home mount (e.g. "/contacts/ct-priya"). */
export async function openContacts(page: Page, path = "/contacts"): Promise<void> {
  const res = await page.request.post(`${XS_E2E_ORIGIN}/__xs-mock/contacts`);
  expect(res.ok(), `mock control /contacts answered ${res.status()}`).toBe(true);
  await signIn(page);
  await page.goto(`/webmail${path}`);
  await expect(page.locator("[data-contact-id]").first()).toBeVisible({ timeout: 30_000 });
}

/** A contact's row in the list, by its card id. */
export const row = (page: Page, id: string) => page.locator(`[data-contact-id="${id}"]`);

/** Every row in the list. */
export const rows = (page: Page) => page.locator("[data-contact-id]");

/** The detail or form pane. */
export const mainPane = (page: Page) => page.locator('main[data-pane="main"]');
