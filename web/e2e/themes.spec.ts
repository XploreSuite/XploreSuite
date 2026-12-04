// SPDX-License-Identifier: AGPL-3.0-only
//
// XploreSuite e2e: the five themes x light/dark on the shared parts of the
// product: the top bar, buttons, inputs and dialogs (the console's command
// palette and the bar's About dialog), and the same bar on the mail app.
//
// Why computed styles and not screenshots: a computed-style snapshot names
// what changed ("primaryButton.backgroundColor"), does not move with font
// hinting, antialiasing, GPU or OS, and is a few hundred bytes per case.
// Colours are normalised to rgba() through a canvas, so oklch()/hex/var()
// spellings compare equal. Pixel baselines would need one set per platform
// and still say only "something moved".
//
// Each case checks fixed rules first, then compares with its snapshot:
//   - <html> carries the theme's id, mode and layout flags;
//   - the colour tokens (--xs-c-*) are the theme's own (themes.generated.ts preview);
//   - the primary button is painted in the primary colour;
//   - text on the bar, buttons, inputs and dialogs meets WCAG AA (4.5:1);
//   - the button shape follows the theme (square / rounded / pill);
//   - the bar looks the same on the console and on mail.
// Snapshots: e2e/__snapshots__/themes.spec.ts/<theme>-<mode>.json, created by
//   npm run test:e2e -- --update-snapshots
// on the first allowed run; review them, then commit them.
//
// The office editor's sheet toolbar is not part of this bundle (office/www is
// its own Application), so it is not reachable here.
import type { Locator, Page } from "@playwright/test";
import { XS_STORAGE_KEYS, XS_THEMES, type XsMode } from "../components/ui/theme/themes.generated";
import { test, expect, signIn, expectMailReady, consoleToolbar } from "./support/fixtures";

const DOMAINS = "/admin/en/Management/x:Domain";
const MODES: XsMode[] = ["light", "dark"];
const AA = 4.5;

interface StyleSnapshot {
  color: string;
  backgroundColor: string;
  effectiveBackground: string;
  contrast: number;
  borderTopColor: string;
  borderTopWidth: string;
  borderTopLeftRadius: string;
  fontFamily: string;
  fontSize: string;
  fontWeight: string;
  lineHeight: string;
  height: number;
  paddingLeft: string;
  boxShadow: string;
}

/**
 * Computed style of the element, colours as rgba(); `effectiveBackground` is
 * what is painted behind it (its own and its ancestors' backgrounds, composited,
 * through shadow roots), `contrast` its text colour's WCAG ratio against that.
 */
async function styleOf(locator: Locator): Promise<StyleSnapshot> {
  await expect(locator).toBeVisible();
  return locator.evaluate((el) => {
    const ctx = document.createElement("canvas").getContext("2d", { willReadFrequently: true })!;
    const rgba = (value: string): [number, number, number, number] => {
      ctx.clearRect(0, 0, 1, 1);
      ctx.fillStyle = "rgba(0, 0, 0, 0)";
      ctx.fillStyle = value;
      ctx.fillRect(0, 0, 1, 1);
      const [r, g, b, a] = ctx.getImageData(0, 0, 1, 1).data;
      return [r, g, b, Math.round((a / 255) * 1000) / 1000];
    };
    const text = ([r, g, b, a]: number[]) => `rgba(${r}, ${g}, ${b}, ${a})`;
    const parentOf = (node: Element): Element | null =>
      node.parentElement ?? ((node.parentNode as ShadowRoot | null)?.host ?? null);

    // Background layers from the element up, composited top-down over white.
    const layers: number[][] = [];
    for (let node: Element | null = el; node; node = parentOf(node)) {
      const bg = rgba(getComputedStyle(node).backgroundColor);
      if (bg[3] > 0) layers.push(bg);
      if (bg[3] >= 1) break;
    }
    let base = [255, 255, 255];
    for (const [r, g, b, a] of layers.reverse()) base = [r * a + base[0] * (1 - a), g * a + base[1] * (1 - a), b * a + base[2] * (1 - a)];
    const back = base.map(Math.round);

    const s = getComputedStyle(el);
    const fgRaw = rgba(s.color);
    const fg = [0, 1, 2].map((i) => Math.round(fgRaw[i] * fgRaw[3] + back[i] * (1 - fgRaw[3])));
    const lum = (c: number[]) => {
      const [r, g, b] = c.map((v) => {
        const x = v / 255;
        return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4;
      });
      return 0.2126 * r + 0.7152 * g + 0.0722 * b;
    };
    const [hi, lo] = [lum(fg), lum(back)].sort((a, b) => b - a);
    return {
      color: text(fgRaw),
      backgroundColor: text(rgba(s.backgroundColor)),
      effectiveBackground: text([...back, 1]),
      contrast: Math.round(((hi + 0.05) / (lo + 0.05)) * 100) / 100,
      borderTopColor: text(rgba(s.borderTopColor)),
      borderTopWidth: s.borderTopWidth,
      borderTopLeftRadius: s.borderTopLeftRadius,
      fontFamily: s.fontFamily,
      fontSize: s.fontSize,
      fontWeight: s.fontWeight,
      lineHeight: s.lineHeight,
      height: Math.round(el.getBoundingClientRect().height),
      paddingLeft: s.paddingLeft,
      boxShadow: s.boxShadow,
    };
  });
}

/** CSS colours (any spelling) as rgba(), normalised like styleOf. */
async function normalise(page: Page, colours: Record<string, string>): Promise<Record<string, string>> {
  return page.evaluate((input) => {
    const ctx = document.createElement("canvas").getContext("2d", { willReadFrequently: true })!;
    const out: Record<string, string> = {};
    for (const [key, value] of Object.entries(input)) {
      ctx.clearRect(0, 0, 1, 1);
      ctx.fillStyle = "rgba(0, 0, 0, 0)";
      ctx.fillStyle = value;
      ctx.fillRect(0, 0, 1, 1);
      const [r, g, b, a] = ctx.getImageData(0, 0, 1, 1).data;
      out[key] = `rgba(${r}, ${g}, ${b}, ${Math.round((a / 255) * 1000) / 1000})`;
    }
    return out;
  }, colours);
}

const kebab = (key: string) => key.replace(/[A-Z]/g, (m) => `-${m.toLowerCase()}`);

/** Waits for running CSS animations and transitions under `locator` (dialogs fade/scale in). */
async function settle(locator: Locator): Promise<void> {
  await locator.evaluate((el) => Promise.all(el.getAnimations({ subtree: true }).map((a) => a.finished.catch(() => undefined))));
}

for (const theme of XS_THEMES) {
  for (const mode of MODES) {
    test(`${theme.name} (${theme.id}), ${mode}`, async ({ page }) => {
      await page.emulateMedia({ colorScheme: mode, reducedMotion: "reduce" });
      await page.addInitScript(
        ([themeKey, themeId, modeKey, modeValue]) => {
          localStorage.setItem(themeKey, themeId);
          localStorage.setItem(modeKey, modeValue);
        },
        [XS_STORAGE_KEYS.theme, theme.id, XS_STORAGE_KEYS.mode, mode],
      );
      await signIn(page);
      await page.goto(DOMAINS);
      await expect(consoleToolbar(page)).toBeVisible({ timeout: 30_000 });
      await expect(page.getByRole("heading", { name: "Domains", level: 1 })).toBeVisible();

      // <html>: theme, mode and the theme's layout flags.
      const html = page.locator("html");
      await expect(html).toHaveAttribute("data-xs-theme", theme.id);
      await expect(html).toHaveAttribute("data-xs-mode", mode);
      await expect(html).toHaveClass(new RegExp(`\\b${mode}\\b`));
      for (const [attr, value] of Object.entries(theme.attrs)) await expect(html).toHaveAttribute(attr, value);

      // The colour tokens are this theme's.
      const tokenValues = await page.evaluate((keys) => {
        const style = getComputedStyle(document.documentElement);
        return Object.fromEntries(keys.map((k) => [k, style.getPropertyValue(`--xs-c-${k}`).trim()]));
      }, theme.preview.map((p) => kebab(p.key)));
      const actualTokens = await normalise(page, tokenValues);
      const expectedTokens = await normalise(page, Object.fromEntries(theme.preview.map((p) => [kebab(p.key), p[mode]])));
      expect(actualTokens).toEqual(expectedTokens);

      const bodyFont = await page.evaluate(() => getComputedStyle(document.body).fontFamily);
      expect(bodyFont).toContain(theme.fonts.ui);

      // The parts.
      const topBar = await styleOf(page.locator("xs-bar .bar"));
      const primaryButton = await styleOf(page.getByRole("button", { name: "Create domain" }));
      const outlineButton = await styleOf(page.getByRole("button", { name: "User menu" }));
      // The list's filter fields sit in its collapsed "Filters" panel; open it to reach the text input.
      await page.getByRole("button", { name: "Filters" }).click();
      const nameFilter = page.getByPlaceholder("Search name...");
      await expect(nameFilter).toBeVisible();
      await settle(nameFilter);
      const input = await styleOf(nameFilter);

      await page.getByRole("button", { name: /Search pages, fields, settings/ }).first().click();
      // Hidden dialogs (the bar's About) are not in the accessibility tree, so this is the palette.
      const palette = page.getByRole("dialog").last();
      await expect(palette).toBeVisible();
      await settle(palette);
      const dialog = await styleOf(palette);
      const dialogInput = await styleOf(palette.getByRole("combobox").or(palette.getByRole("textbox")).first());
      await page.keyboard.press("Escape");
      await expect(palette).toBeHidden();

      await page.locator('xs-bar .bar [data-act="about"]').click();
      const about = page.locator("xs-bar .dialog");
      await expect(about).toBeVisible();
      await settle(about);
      const aboutDialog = await styleOf(about);
      await page.keyboard.press("Escape");
      await expect(about).toBeHidden();

      // Fixed rules.
      expect(primaryButton.backgroundColor, "primary button in the primary colour").toBe(expectedTokens.primary);
      for (const [name, part] of Object.entries({ topBar, primaryButton, outlineButton, input, dialog, dialogInput, aboutDialog })) {
        expect(part.contrast, `${name}: text contrast ${part.contrast}:1 (WCAG AA needs ${AA}:1)`).toBeGreaterThanOrEqual(AA);
      }
      expect(dialog.effectiveBackground).not.toBe(await normalise(page, { x: "transparent" }).then((v) => v.x));
      const radius = parseFloat(primaryButton.borderTopLeftRadius);
      switch (theme.layout.buttonShape) {
        case "square":
          expect(radius, "square buttons").toBeLessThanOrEqual(4);
          break;
        case "pill":
          expect(radius, "pill buttons").toBeGreaterThanOrEqual(primaryButton.height / 2 - 1);
          break;
        case "rounded":
          expect(radius, "rounded buttons").toBeGreaterThan(2);
          expect(radius, "rounded, not pill").toBeLessThan(primaryButton.height / 2 - 1);
          break;
      }

      // The same bar on mail.
      await page.goto("/webmail/en/mail");
      await expectMailReady(page);
      await expect(html).toHaveAttribute("data-xs-theme", theme.id);
      const mailTopBar = await styleOf(page.locator("xs-bar .bar"));
      expect(mailTopBar, "the shared bar looks the same on mail and on the console").toEqual(topBar);

      const snapshot = { theme: theme.id, mode, topBar, primaryButton, outlineButton, input, dialog, dialogInput, aboutDialog };
      expect(`${JSON.stringify(snapshot, null, 2)}\n`).toMatchSnapshot(`${theme.id}-${mode}.json`);
    });
  }
}
