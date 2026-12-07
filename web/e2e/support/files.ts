// SPDX-License-Identifier: AGPL-3.0-only
//
// XploreSuite e2e: what the Files spec needs. Each test seeds the emulator's Files
// (POST /__xs-mock/files, e2e/support/mock-files.ts: the Kovalam Spice folders and files, a shared
// folder, the storage quota), signs in and opens a Files route. The emulator keeps what the app
// writes (FileNode/set, uploads) until the next reset, which the `mock` fixture does before every test.
//
// The same guards as the calendar and contacts specs (e2e/support/calendar.ts): no page error, no
// foreign request and no console error but the 404 that says the server has no organisation appearance.
import type { Page } from "@playwright/test";
import { XS_E2E_ORIGIN } from "./env";
import { signIn } from "./fixtures";
import { test, expect } from "./calendar";

export { test, expect };

/** A Files route: the folder path, each part encoded. */
export const filesPath = (...folders: string[]) => `/files${folders.map((f) => `/${encodeURIComponent(f)}`).join("")}`;

/** Seeds Files, signs in and opens `path` under the home mount (e.g. filesPath("Menus")). */
export async function openFiles(page: Page, path = "/files"): Promise<void> {
  const res = await page.request.post(`${XS_E2E_ORIGIN}/__xs-mock/files`);
  expect(res.ok(), `mock control /files answered ${res.status()}`).toBe(true);
  await signIn(page);
  await page.goto(`/webmail${path}`);
  await expect(page.locator("[data-resource]").first()).toBeVisible({ timeout: 30_000 });
}

/** A file or folder in the list or grid, by name. */
export const item = (page: Page, name: string) => page.locator(`[data-resource="${name}"]`);

/** Every item in the list or grid. */
export const items = (page: Page) => page.locator("[data-resource]");

/** A toast, by its title (the same words also go to the screen-reader live region). */
export const toast = (page: Page, title: string) => page.getByRole("region", { name: "Notifications" }).getByText(title, { exact: true });

/** Opens an item's ⋮ menu and picks `action`. */
export async function itemAction(page: Page, name: string, action: string): Promise<void> {
  await page.getByRole("button", { name: `More actions for ${name}` }).first().click();
  await page.getByRole("menuitem", { name: action }).click();
}
