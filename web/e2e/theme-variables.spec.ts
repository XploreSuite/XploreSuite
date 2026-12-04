// SPDX-License-Identifier: AGPL-3.0-only
//
// XploreSuite e2e: every theme variable the shipped stylesheets use resolves, for the five
// themes x light/dark, in mail and in the console. Runs against the built bundle (see
// playwright.config.ts), not the sources. (The sign-in form is the server's own page, which
// this suite's emulated server stands in for; tests/e2e and the dev-instance screenshots cover it.)
//
// Why: the components paint with Tailwind's --color-* (and the console's shadcn names), which
// app/xploresuite.css and admin/index.css map onto the theme tokens (--xs-c-*, xs-tokens.css).
// When a name has no value on the page (a token renamed, a mapping not shipped, a stale tokens
// file), every utility that uses it falls back silently: transparent surfaces, currentColor
// borders, square buttons. Nothing else fails then, so this names each empty variable.
import { XS_STORAGE_KEYS, XS_THEMES, type XsMode } from "../components/ui/theme/themes.generated";
import { test, expect, signIn, expectMailReady } from "./support/fixtures";
import { collectThemeVariables } from "./support/theme-variables";

const DOMAINS = "/admin/en/Management/x:Domain";
const MODES: XsMode[] = ["light", "dark"];

for (const theme of XS_THEMES) {
  for (const mode of MODES) {
    test(`theme variables resolve: ${theme.id}, ${mode}`, async ({ page }) => {
      test.setTimeout(120_000);
      await page.emulateMedia({ colorScheme: mode });
      await page.addInitScript(
        ([themeKey, themeId, modeKey, modeValue]) => {
          localStorage.setItem(themeKey, themeId);
          localStorage.setItem(modeKey, modeValue);
        },
        [XS_STORAGE_KEYS.theme, theme.id, XS_STORAGE_KEYS.mode, mode],
      );

      const check = async (where: string) => {
        const html = page.locator("html");
        await expect(html, `${where}: theme`).toHaveAttribute("data-xs-theme", theme.id);
        await expect(html, `${where}: mode`).toHaveAttribute("data-xs-mode", mode);
        // Stylesheets of a route arrive with it: wait until the set stops growing.
        await expect
          .poll(async () => (await page.evaluate(collectThemeVariables)).used.length, { timeout: 15_000, intervals: [500, 1_000] })
          .toBeGreaterThan(0);
        const report = await page.evaluate(collectThemeVariables);
        expect(report.unreadable, `${where}: stylesheets that could not be read`).toEqual([]);
        expect(report.empty, `${where}: theme variables that compute to "" (used by ${report.used.length})`).toEqual([]);
        return report;
      };

      await signIn(page);
      await page.goto("/webmail/en/mail");
      await expectMailReady(page);
      const mail = await check("mail");
      // The mail app does use the theme colours (a broken scan would make this pass vacuously).
      for (const name of ["--color-background", "--color-primary", "--color-border", "--color-card", "--color-accent"]) {
        expect(mail.used, `mail uses ${name}`).toContain(name);
      }

      await page.goto(DOMAINS);
      await expect(page.locator("main, [role=main]").first()).toBeVisible({ timeout: 30_000 });
      const admin = await check("console");
      for (const name of ["--background", "--primary", "--border"]) {
        expect(admin.used.includes(name) || admin.used.includes(`--color-${name.slice(2)}`), `console uses ${name}`).toBe(true);
      }
    });
  }
}

// The check itself: with a tokens file from before the theme runtime (as a browser that cached
// it from an older release would still have, the bug this suite was written for), the mail
// app's colours must be reported empty, not pass.
test("theme variables: a stale tokens file is caught", async ({ page }) => {
  test.setTimeout(120_000);
  await page.route("**/branding/xploresuite/xs-tokens.css*", (route) =>
    route.fulfill({ status: 200, contentType: "text/css", body: ":root { --xs-primary: #5a3dcd; --xs-bar-h: 48px; }" }),
  );
  await signIn(page);
  await page.goto("/webmail/en/mail");
  await expectMailReady(page);
  await expect
    .poll(async () => (await page.evaluate(collectThemeVariables)).empty, { timeout: 15_000 })
    .toEqual(expect.arrayContaining(["--color-background", "--color-primary", "--color-border"]));
});
