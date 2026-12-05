// SPDX-License-Identifier: AGPL-3.0-only
//
// XploreSuite e2e: the test object every spec in e2e/ uses.
//
// - `mock`: the emulated server's controls (e2e/support/xs-stalwart.mjs). It is
//   reset before every test, so tests start signed out with scenario "admin".
// - automatic guards on every page: no uncaught page error, and no request
//   to any host but the test server (XploreSuite sends no third-party
//   traffic by default; anything else is answered with an abort).
// - on failure, the server's request log is attached to the report.
//
// Helpers: signIn (the shipped OAuth sign-in, through the server's own sign-in
// page), expectSignedOut, the shared bar's parts.
import { test as base, expect, type APIRequestContext, type Locator, type Page } from "@playwright/test";
import { XS_E2E_ORIGIN, XS_E2E_PASSWORD, XS_E2E_USER } from "./env";

export type Scenario = "admin" | "setup" | "forbidden" | "schema-error";

export interface MockLog {
  scenario: Scenario;
  requests: { method: string; path: string; status: number }[];
  revoked: string[];
  issuedRefreshTokens: string[];
}

/** Mailbox metadata of the Inbox, by namespace ("org.xploresuite.settings.shard.3"). */
export interface MockMetadata {
  metadata: Record<string, unknown>;
  privateMetadata: Record<string, unknown>;
}

export class Mock {
  constructor(private readonly request: APIRequestContext) {}

  private async post(path: string): Promise<void> {
    const res = await this.request.post(`${XS_E2E_ORIGIN}/__xs-mock${path}`);
    expect(res.ok(), `mock control ${path} answered ${res.status()}`).toBe(true);
  }

  reset(): Promise<void> {
    return this.post("/reset");
  }

  scenario(name: Scenario): Promise<void> {
    return this.post(`/scenario?name=${encodeURIComponent(name)}`);
  }

  /** Every access token stops working; the refresh tokens still renew them. */
  expireAccessTokens(): Promise<void> {
    return this.post("/expire-access");
  }

  /** Every access and refresh token stops working: the session cannot be renewed. */
  expireSession(): Promise<void> {
    return this.post("/expire-all");
  }

  /** The Inbox's metadata the server keeps (settings that follow the user, e.g. the light/dark mode). */
  async metadata(): Promise<MockMetadata> {
    const res = await this.request.get(`${XS_E2E_ORIGIN}/__xs-mock/metadata`);
    expect(res.ok()).toBe(true);
    return (await res.json()) as MockMetadata;
  }

  /** Replaces the Inbox's metadata (as if another device had written it). */
  async setMetadata(metadata: Partial<MockMetadata>): Promise<void> {
    const res = await this.request.post(`${XS_E2E_ORIGIN}/__xs-mock/metadata`, { data: metadata });
    expect(res.ok(), `mock control /metadata answered ${res.status()}`).toBe(true);
  }

  async log(): Promise<MockLog> {
    const res = await this.request.get(`${XS_E2E_ORIGIN}/__xs-mock/log`);
    expect(res.ok()).toBe(true);
    return (await res.json()) as MockLog;
  }
}

export const test = base.extend<{ mock: Mock; guards: void }>({
  // (Playwright's `use` callback is named `provide` here: the React hooks lint rule reads `use(...)` as a hook.)
  mock: async ({ request }, provide) => {
    const mock = new Mock(request);
    await mock.reset();
    await provide(mock);
  },
  guards: [
    async ({ page, mock }, provide, testInfo) => {
      const pageErrors: string[] = [];
      const foreign: string[] = [];
      page.on("pageerror", (err) => pageErrors.push(err.message));
      await page.context().route(
        (url) => url.origin !== XS_E2E_ORIGIN && (url.protocol === "http:" || url.protocol === "https:" || url.protocol === "ws:" || url.protocol === "wss:"),
        (route) => {
          foreign.push(route.request().url());
          return route.abort("blockedbyclient");
        },
      );
      await provide();
      if (testInfo.status !== testInfo.expectedStatus) {
        await testInfo.attach("xs-stalwart log", { body: JSON.stringify(await mock.log(), null, 2), contentType: "application/json" });
      }
      expect(foreign, "requests to hosts other than the test server").toEqual([]);
      expect(pageErrors, "uncaught page errors").toEqual([]);
    },
    { auto: true },
  ],
});

export { expect };

const IDP_PATH = /^\/auth\/authorize$/;
/** Pages that belong to signing in, not to the app. */
const SIGN_IN_PATH = /^\/auth\/authorize$|\/oauth\/callback\/?$|\/auth\/callback\/?$|\/login\/?$/;

function pathOf(page: Page): string {
  return new URL(page.url()).pathname;
}

/**
 * Signs in the way a user does with the shipped build: open `start` (default
 * the home mount), let the sign-in page send the browser to the server's own
 * sign-in form (or press its one button when it waits, e.g. after a sign-out),
 * enter the account, and wait until the app (not a sign-in page) is shown.
 */
export async function signIn(page: Page, start = "/webmail/"): Promise<void> {
  await page.goto(start);
  await expect(async () => {
    if (IDP_PATH.test(pathOf(page))) return;
    const button = page.getByRole("button", { name: /^sign in$/i });
    if ((await button.isVisible()) && (await button.isEnabled())) await button.click();
    expect(pathOf(page)).toMatch(IDP_PATH);
  }).toPass({ timeout: 30_000, intervals: [250, 500, 1_000] });
  await page.getByLabel("Email").fill(XS_E2E_USER);
  await page.getByLabel("Password").fill(XS_E2E_PASSWORD);
  await page.getByRole("button", { name: /^sign in$/i }).click();
  await page.waitForURL((url) => url.origin === XS_E2E_ORIGIN && !SIGN_IN_PATH.test(url.pathname), { timeout: 30_000 });
}

/** The page shows a sign-in step (the product's sign-in page or the server's form), not the app. */
export async function expectSignedOut(page: Page): Promise<void> {
  await expect.poll(() => SIGN_IN_PATH.test(pathOf(page)) && !/\/oauth\/callback|\/auth\/callback/.test(pathOf(page)), {
    message: "expected a sign-in page",
    timeout: 30_000,
  }).toBe(true);
}

/** The mail app's start page is up (its folder list names the inbox). */
export async function expectMailReady(page: Page): Promise<void> {
  await expect(page.getByText(/^inbox$/i).first()).toBeVisible({ timeout: 30_000 });
}

/** The suite bar across the top (components/xploresuite/xs-top-bar.tsx, the library TopBar). */
export function sharedBar(page: Page): Locator {
  return page.locator('[data-testid="xs-top-bar"]');
}

/** The bar's light/dark button: two states, labelled "Switch to light/dark mode". */
export function barThemeSwitch(page: Page): Locator {
  return page.locator('[data-testid="xs-top-bar"] .xs-top-tools > button[data-optional]');
}

/** The bar's account button (signed in only); its menu holds Settings, the theme choice, About and Sign out. */
export function barAccountButton(page: Page): Locator {
  return page.locator('[data-testid="xs-top-bar"] .xs-top-av');
}

/**
 * Opens the bar's account menu and returns it. Tries again while the page is still settling: a
 * non-modal menu closes when the page moves the focus (the mail list taking it once it has loaded).
 */
export async function openBarAccountMenu(page: Page): Promise<Locator> {
  const menu = page.getByRole("menu", { name: "Account" });
  await expect(async () => {
    if (!(await menu.isVisible())) await barAccountButton(page).click();
    await expect(menu).toBeVisible({ timeout: 1_000 });
  }).toPass({ timeout: 30_000, intervals: [250, 500, 1_000] });
  return menu;
}

export function barSection(page: Page): Locator {
  return page.locator('[data-testid="xs-top-bar"] .xs-top-sect');
}

/** The console's own controls (search, user menu): a toolbar row, not a second top bar. */
export function consoleToolbar(page: Page): Locator {
  return page.getByRole("toolbar", { name: "Console" });
}

/** pathname with %3A shown as ':' (the console's view names contain colons). */
export function readablePath(page: Page): string {
  return decodeURIComponent(pathOf(page));
}
