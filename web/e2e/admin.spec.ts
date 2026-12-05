// SPDX-License-Identifier: AGPL-3.0-only
//
// XploreSuite e2e: the admin / account console as part of the one web app.
// The bundle is served the way Stalwart serves an Application, mounted at
// /webmail (home), /admin and /account, and the server is the stand-in in
// e2e/support/xs-stalwart.mjs (OAuth + PKCE, JMAP, /api/schema, /api/account;
// schema fixture e2e/support/fixtures/admin-schema.json: Management > Domains
// (a list), Settings > Server > System (a singleton form)).
import type { Page } from "@playwright/test";
import { test, expect, signIn, expectSignedOut, expectMailReady, sharedBar, barThemeSwitch, barSection, consoleToolbar, readablePath } from "./support/fixtures";

const DOMAINS = "/Management/x:Domain";
const SYSTEM = "/Settings/x:SystemSettings";

/** The mail app's sign-out: in its account menu (the "Switch account" button), as "Sign out of <account>". */
async function signOutOfMail(page: Page): Promise<void> {
  await page.getByRole("button", { name: /^switch account/i }).first().click();
  await page.getByRole("menu", { name: "Switch account" }).getByRole("menuitem", { name: /^sign out/i }).first().click();
}

/** Client-side navigation: the sidebar's section switcher opens Settings at its landing page (System). */
async function openSettingsSection(page: Page): Promise<void> {
  await page.getByRole("group", { name: "Sections" }).getByRole("button", { name: "Settings" }).click();
}

test.describe("where the console opens", () => {
  test("inside the web app at /webmail/<locale>/admin/", async ({ page }) => {
    await signIn(page);
    await page.goto("/webmail/en/admin/");
    await expect(consoleToolbar(page)).toBeVisible({ timeout: 30_000 });
    await expect(page.getByRole("heading", { name: "Domains", level: 1 })).toBeVisible();
    expect(readablePath(page)).toBe(`/webmail/en/admin${DOMAINS}`);
    await expect(barSection(page)).toHaveText("Admin");
  });

  test("at the /admin section mount, with the console's own clean URLs", async ({ page }) => {
    await signIn(page);
    await page.goto("/admin/");
    await expect(consoleToolbar(page)).toBeVisible({ timeout: 30_000 });
    await expect(page.getByRole("heading", { name: "Domains", level: 1 })).toBeVisible();
    expect(readablePath(page)).toBe(`/admin/en${DOMAINS}`);
    expect(await page.evaluate(() => (window as unknown as Record<string, unknown>).__XPLORESUITE_LITE_MOUNT__)).toBe("/admin");
    expect(await page.evaluate(() => (window as unknown as Record<string, unknown>).__XPLORESUITE_LITE_HOME__)).toBe("/webmail");
    await expect(barSection(page)).toHaveText("Admin");
  });

  test("account mode at the /account section mount and inside the web app", async ({ page }) => {
    await signIn(page);
    for (const [start, prefix] of [["/account/", "/account/en"], ["/webmail/en/account/", "/webmail/en/account"]] as const) {
      await page.goto(start);
      await expect(consoleToolbar(page)).toBeVisible({ timeout: 30_000 });
      expect(readablePath(page).startsWith(prefix)).toBe(true);
      await expect(barSection(page)).toHaveText("Account");
      await expect(sharedBar(page)).toHaveCount(1);
      await expect(page.getByText(/Unknown view|cannot administer|session has expired/i)).toHaveCount(0);
    }
  });
});

test.describe("one product shell", () => {
  test("exactly one top bar and one theme switch on every surface", async ({ page }) => {
    await signIn(page);
    for (const path of ["/webmail/en/mail", "/webmail/en/settings", "/webmail/en/admin/", "/admin/", "/account/"]) {
      // The mail app's own page, not the console mounted inside the web app at /webmail/en/admin/.
      const isMail = path.endsWith("/mail");
      const isSettings = path.endsWith("/settings");
      await page.goto(path);
      if (isMail) await expectMailReady(page);
      else if (isSettings) await expect(page.getByRole("navigation", { name: "Settings" }).first()).toBeVisible({ timeout: 30_000 });
      else await expect(consoleToolbar(page)).toBeVisible({ timeout: 30_000 });

      await expect(sharedBar(page), `one shared bar on ${path}`).toHaveCount(1);
      await expect(barThemeSwitch(page)).toHaveCount(1);
      // No other light/dark switch anywhere on the page (the console's own toggle is gone).
      // (Settings' own nav has a "Theme" section button, so there only the light/dark switches count.)
      const switches = isSettings ? /dark mode|light mode/i : /theme|dark mode|light mode/i;
      await expect(page.getByRole("button", { name: switches }), `theme switches on ${path}`).toHaveCount(1);

      // The console's controls are a row below the bar, not a second fixed header over it.
      if (!isMail && !isSettings) {
        const bar = await sharedBar(page).boundingBox();
        const toolbar = await consoleToolbar(page).boundingBox();
        expect(bar && toolbar).toBeTruthy();
        expect(toolbar!.y).toBeGreaterThanOrEqual(bar!.y + bar!.height - 1);
        const fixedHeaders = await page.evaluate(() =>
          [...document.querySelectorAll("body *")].filter((el) => {
            if (el.closest('[data-testid="xs-top-bar"]') || el.hasAttribute("data-xs-bar-placeholder")) return false;
            const style = getComputedStyle(el);
            const box = el.getBoundingClientRect();
            return (style.position === "fixed" || style.position === "sticky") && box.top <= 1 && box.width >= window.innerWidth * 0.8 && box.height > 0 && box.height < 120;
          }).length,
        );
        expect(fixedHeaders, `full-width headers pinned to the top besides the shared bar on ${path}`).toBe(0);
      }
    }
  });

  test("the bar's theme switch changes the whole product, console and mail alike", async ({ page }) => {
    await page.addInitScript(() => {
      if (!sessionStorage.getItem("xs-e2e-seeded")) {
        localStorage.setItem("xs-theme", "light");
        sessionStorage.setItem("xs-e2e-seeded", "1");
      }
    });
    await signIn(page);
    await page.goto("/admin/");
    await expect(consoleToolbar(page)).toBeVisible({ timeout: 30_000 });
    await expect(page.locator("html")).toHaveAttribute("data-xs-mode", "light");

    // the toggle shows light; one press is dark, and it then offers light.
    await barThemeSwitch(page).click();
    await expect(page.locator("html")).toHaveAttribute("data-xs-mode", "dark");
    await expect(page.locator("html")).toHaveClass(/\bdark\b/);
    await expect(barThemeSwitch(page)).toHaveAttribute("aria-label", "Switch to light mode");

    await page.goto("/webmail/en/mail");
    await expectMailReady(page);
    await expect(page.locator("html")).toHaveAttribute("data-xs-mode", "dark");
    expect(await page.evaluate(() => localStorage.getItem("xs-theme"))).toBe("dark");
  });
});

test.describe("addresses", () => {
  test("a deep link survives a reload", async ({ page }) => {
    await signIn(page);
    await page.goto(`/admin/en${SYSTEM}`);
    await expect(page.getByRole("heading", { name: "System settings", level: 1 })).toBeVisible({ timeout: 30_000 });
    await page.reload();
    await expect(page.getByRole("heading", { name: "System settings", level: 1 })).toBeVisible({ timeout: 30_000 });
    expect(readablePath(page)).toBe(`/admin/en${SYSTEM}`);

    await page.goto(`/webmail/en/admin${SYSTEM}`);
    await expect(page.getByRole("heading", { name: "System settings", level: 1 })).toBeVisible({ timeout: 30_000 });
    await page.reload();
    await expect(page.getByRole("heading", { name: "System settings", level: 1 })).toBeVisible({ timeout: 30_000 });
    expect(readablePath(page)).toBe(`/webmail/en/admin${SYSTEM}`);
  });

  test("a deep link opened signed out comes back to that page after sign-in", async ({ page }) => {
    await signIn(page, `/admin/en${SYSTEM}`);
    await expect(page.getByRole("heading", { name: "System settings", level: 1 })).toBeVisible({ timeout: 30_000 });
    expect(readablePath(page)).toBe(`/admin/en${SYSTEM}`);
  });

  test("a deep link without a locale gets the preferred one", async ({ page }) => {
    await signIn(page);
    await page.goto(`/admin${SYSTEM}`);
    await expect(page.getByRole("heading", { name: "System settings", level: 1 })).toBeVisible({ timeout: 30_000 });
    expect(readablePath(page)).toBe(`/admin/en${SYSTEM}`);
  });

  test("back and forward move between console pages without a page load", async ({ page }) => {
    await signIn(page);
    await page.goto(`/admin/en${DOMAINS}`);
    await expect(page.getByRole("heading", { name: "Domains", level: 1 })).toBeVisible({ timeout: 30_000 });
    const documents: string[] = [];
    page.on("request", (req) => {
      if (req.isNavigationRequest() && req.frame() === page.mainFrame()) documents.push(req.url());
    });
    await openSettingsSection(page);
    await expect(page.getByRole("heading", { name: "System settings", level: 1 })).toBeVisible();
    await page.goBack();
    await expect(page.getByRole("heading", { name: "Domains", level: 1 })).toBeVisible();
    await page.goForward();
    await expect(page.getByRole("heading", { name: "System settings", level: 1 })).toBeVisible();
    expect(documents).toEqual([]);
  });

  test("an unknown console page falls back to the console's start page", async ({ page }) => {
    await signIn(page);
    await page.goto("/admin/en/Nowhere/x:NoSuchThing");
    await expect(page.getByRole("heading", { name: "Domains", level: 1 })).toBeVisible({ timeout: 30_000 });
    expect(readablePath(page)).toBe(`/admin/en${DOMAINS}`);
  });

  test("the other apps' addresses under /admin and /account go to the home mount, query kept", async ({ page }) => {
    await signIn(page);
    const seen: string[] = [];
    page.on("framenavigated", (frame) => {
      if (frame === page.mainFrame()) seen.push(frame.url());
    });
    for (const [from, to] of [
      ["/admin/en/mail?xs=1", "/webmail/en/mail?xs=1"],
      ["/admin/en/calendar", "/webmail/en/calendar"],
      ["/account/en/contacts", "/webmail/en/contacts"],
      ["/admin/en/settings", "/webmail/en/settings"],
    ] as const) {
      seen.length = 0;
      await page.goto(from);
      await expect.poll(() => seen.some((url) => url.startsWith(`${new URL(page.url()).origin}${to}`)), { timeout: 30_000, message: `${from} -> ${to}` }).toBe(true);
      expect(new URL(page.url()).pathname.startsWith("/webmail/")).toBe(true);
    }
  });

  test("the sign-in page and OAuth callback always run on the home mount", async ({ page }) => {
    const documents: string[] = [];
    page.on("framenavigated", (frame) => {
      if (frame === page.mainFrame()) documents.push(new URL(frame.url()).pathname);
    });
    await page.goto("/admin/en/login");
    // Signed out, the sign-in page sends the browser on to the server's sign-in at once.
    await page.waitForURL((url) => url.pathname === "/auth/authorize", { timeout: 30_000 });
    expect(documents).toContain("/webmail/en/login");
    const request = new URL(page.url()).searchParams;
    // One redirect URI for every mount and locale: the home mount's.
    expect(request.get("redirect_uri")).toBe(`${new URL(page.url()).origin}/webmail/oauth/callback`);
    expect(request.get("client_id")).toBe("xploresuite-web");
    expect(request.get("code_challenge_method")).toBe("S256");
  });
});

test.describe("first-run setup", () => {
  test("a server waiting for setup shows the wizard at /setup and in the console", async ({ page, mock }) => {
    await mock.scenario("setup");
    await signIn(page);
    for (const path of ["/admin/en/setup", "/webmail/en/setup", "/admin/"]) {
      await page.goto(path);
      await expect(page.getByRole("heading", { name: /^Welcome to XploreSuite$/, level: 1 })).toBeVisible({ timeout: 30_000 });
      // No upstream product name on screen (brand rule); innerText leaves out scripts and hidden text.
      await expect(page.locator("body")).not.toContainText(/Stalwart|Bulwark|\bibis\b/i, { useInnerText: true });
      await expect(sharedBar(page)).toHaveCount(1);
    }
  });

  test("a server that is set up sends /setup on to the console", async ({ page }) => {
    await signIn(page);
    await page.goto("/admin/en/setup");
    await expect(page.getByRole("heading", { name: "Domains", level: 1 })).toBeVisible({ timeout: 30_000 });
    expect(readablePath(page)).toBe(`/admin/en${DOMAINS}`);
  });
});

test.describe("failures", () => {
  test("an account that may not administer the server is told so and can switch user", async ({ page, mock }) => {
    await mock.scenario("forbidden");
    await signIn(page);
    await page.goto("/admin/");
    await expect(page.getByRole("alert").filter({ hasText: "Your account cannot administer this server." })).toBeVisible({ timeout: 30_000 });
    await page.getByRole("button", { name: "Sign in as another user" }).click();
    await expectSignedOut(page);
  });

  test("a schema that fails to load can be retried", async ({ page, mock }) => {
    await mock.scenario("schema-error");
    await signIn(page);
    await page.goto("/admin/");
    const retry = page.getByRole("button", { name: "Retry" });
    await expect(retry).toBeVisible({ timeout: 30_000 });
    await mock.scenario("admin");
    await retry.click();
    await expect(page.getByRole("heading", { name: "Domains", level: 1 })).toBeVisible({ timeout: 30_000 });
  });

  test("an expired access token is renewed once, through the web session", async ({ page, mock }) => {
    await signIn(page);
    await page.goto(`/admin/en${DOMAINS}`);
    await expect(page.getByRole("heading", { name: "Domains", level: 1 })).toBeVisible({ timeout: 30_000 });
    const before = (await mock.log()).requests.length;
    await mock.expireAccessTokens();
    await openSettingsSection(page);
    await expect(page.getByRole("heading", { name: "System settings", level: 1 })).toBeVisible({ timeout: 30_000 });
    const after = (await mock.log()).requests.slice(before);
    const refreshes = after.filter((r) => r.method === "POST" && r.path === "/auth/token" && r.status === 200);
    expect(after.some((r) => r.status === 401), "the server refused the old token").toBe(true);
    expect(refreshes.length, "one renewal (single flight), not one per request").toBe(1);
  });

  test("a session that cannot be renewed asks to sign in again", async ({ page, mock }) => {
    await signIn(page);
    await page.goto(`/admin/en${DOMAINS}`);
    await expect(page.getByRole("heading", { name: "Domains", level: 1 })).toBeVisible({ timeout: 30_000 });
    await mock.expireSession();
    await openSettingsSection(page);
    const signInAgain = page.getByRole("button", { name: "Sign in again" });
    await expect.poll(async () => (await signInAgain.isVisible()) || /\/login\/?$|^\/auth\/authorize$/.test(new URL(page.url()).pathname), { timeout: 30_000 }).toBe(true);
    await expect(page.getByRole("heading", { name: "System settings", level: 1 })).toHaveCount(0);
  });
});

test.describe("one session", () => {
  test("signing out in the console signs out of mail too, and revokes the session", async ({ page, mock }) => {
    await signIn(page);
    await page.goto("/admin/");
    await expect(consoleToolbar(page)).toBeVisible({ timeout: 30_000 });
    const { issuedRefreshTokens } = await mock.log();
    expect(issuedRefreshTokens.length).toBeGreaterThan(0);

    await page.getByRole("button", { name: "User menu" }).click();
    await page.getByRole("menuitem", { name: "Logout" }).click();
    await expectSignedOut(page);
    expect(new URL(page.url()).pathname.startsWith("/admin/"), "sign-in runs on the home mount").toBe(false);
    await expect.poll(async () => (await mock.log()).revoked.some((t) => issuedRefreshTokens.includes(t)), { timeout: 10_000 }).toBe(true);

    await page.goto("/webmail/en/mail");
    await expectSignedOut(page);
    await expect(page.getByText(/^inbox$/i)).toHaveCount(0);
  });

  test("signing out of mail signs out of the console too", async ({ page }) => {
    await signIn(page);
    await page.goto("/webmail/en/mail");
    await expectMailReady(page);
    await signOutOfMail(page);
    await expectSignedOut(page);

    for (const path of ["/admin/", "/webmail/en/admin/", "/account/"]) {
      await page.goto(path);
      await expectSignedOut(page);
      await expect(consoleToolbar(page)).toHaveCount(0);
    }
  });

  test("a sign-out in one tab ends the console in another", async ({ page, context }) => {
    await signIn(page);
    const console2 = await context.newPage();
    await console2.goto("/admin/");
    await expect(consoleToolbar(console2)).toBeVisible({ timeout: 30_000 });

    await page.goto("/webmail/en/mail");
    await expectMailReady(page);
    await signOutOfMail(page);
    await expectSignedOut(page);

    // The other tab may notice at once (storage event) or at its next request; a reload must not show the console.
    await console2.reload();
    await expectSignedOut(console2);
    await console2.close();
  });
});
