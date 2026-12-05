// SPDX-License-Identifier: AGPL-3.0-only
// The component gallery in every theme x mode: renders, looks as reviewed, passes axe, shows focus.
import { test, expect, type Page } from "@playwright/test";
import { readFileSync } from "node:fs";

const AXE = readFileSync(require.resolve("axe-core/axe.min.js"), "utf8");
const THEMES = ["calm-indigo", "crisp-grid", "friendly-rounded", "bold-navy", "paper-ink"] as const;
const MODES = ["light", "dark"] as const;

async function open(page: Page, query: string) {
  await page.goto(`/en/ui?${query}`, { waitUntil: "load" });
  await page.waitForSelector("[data-gallery-ready]");
  await page.evaluate(() => document.fonts.ready);
}

for (const theme of THEMES) {
  for (const mode of MODES) {
    test.describe(`${theme} ${mode}`, () => {
      test("every section renders in the theme scope", async ({ page }) => {
        await open(page, `theme=${theme}&mode=${mode}`);
        const scope = page.locator(".xs-gal");
        await expect(scope).toHaveAttribute("data-xs-theme", theme);
        await expect(scope).toHaveAttribute("data-xs-mode", mode);
        const sections = await page.locator(".xs-gal-section").count();
        expect(sections).toBeGreaterThan(20);
        // no section is empty
        const empty = await page.locator(".xs-gal-cell > .xs-scope:empty").count();
        expect(empty).toBe(0);
        // the scope really carries the theme's tokens (a calc that would be empty if a token were missing)
        const tokens = await scope.evaluate((el) => {
          const cs = getComputedStyle(el);
          return ["--xs-c-primary", "--xs-c-surface", "--xs-r-btn", "--xs-ui-btn-h", "--xs-font-ui", "--xs-dur-fast"].map((n) => cs.getPropertyValue(n).trim());
        });
        for (const t of tokens) expect(t).not.toBe("");
      });

      test("looks as reviewed (visual snapshot)", async ({ page }) => {
        await open(page, `theme=${theme}&mode=${mode}`);
        await page.addStyleTag({ content: "*,*::before,*::after{animation-play-state:paused!important;caret-color:transparent!important}" });
        await expect(page.locator(".xs-gal-main")).toHaveScreenshot(`gallery-${theme}-${mode}.png`);
      });

      test("passes axe (WCAG 2.1 AA)", async ({ page }) => {
        await open(page, `theme=${theme}&mode=${mode}`);
        await page.addScriptTag({ content: AXE });
        const result = await page.evaluate(async () => {
          // @ts-expect-error axe is injected above
          const r = await window.axe.run(document.querySelector(".xs-gal-main"), {
            runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"] },
          });
          return r.violations.map((v: { id: string; impact: string; nodes: { target: string[] }[] }) => ({
            id: v.id,
            impact: v.impact,
            targets: v.nodes.slice(0, 5).map((n) => n.target.join(" ")),
            count: v.nodes.length,
          }));
        });
        expect(result, JSON.stringify(result, null, 2)).toEqual([]);
      });
    });
  }
}

test("matrix view: every section in all ten theme x mode cells", async ({ page }) => {
  await open(page, "view=matrix");
  const sections = await page.locator(".xs-gal-section").count();
  const cells = await page.locator(".xs-gal-cell").count();
  expect(cells).toBe(sections * 10);
});

test("keyboard: Tab shows the theme's focus ring on library controls", async ({ page }) => {
  await open(page, "theme=calm-indigo&mode=light&only=button");
  const btn = page.locator('[data-cell^="button--"] .xs-btn[data-variant="secondary"]').first();
  await btn.focus();
  await page.keyboard.press("Shift+Tab");
  await page.keyboard.press("Tab");
  const outline = await page.evaluate(() => {
    const el = document.activeElement as HTMLElement;
    const cs = getComputedStyle(el);
    return { style: cs.outlineStyle, width: cs.outlineWidth };
  });
  expect(outline.style).toBe("solid");
  expect(outline.width).toBe("2px");
});

test("reduced motion: the theme's motion tokens collapse", async ({ browser }) => {
  const ctx = await browser.newContext({ reducedMotion: "reduce" });
  const page = await ctx.newPage();
  await open(page, "theme=friendly-rounded&mode=light&only=button");
  const v = await page.locator(".xs-gal-cell > .xs-scope").first().evaluate((el) => {
    const cs = getComputedStyle(el);
    return { press: cs.getPropertyValue("--xs-press-scale").trim(), dialog: cs.getPropertyValue("--xs-motion-dialog").trim() };
  });
  expect(v.press).toBe("1");
  expect(v.dialog).toBe("none");
  await ctx.close();
});

test("display utilities: a screen can show and hide a library element per breakpoint", async ({ page }) => {
  // styles/display.css: the library is unlayered, so without it <Button className="md:hidden"> never hides.
  const probe = async () =>
    page.evaluate(() => {
      const make = (cls: string) => {
        const b = document.createElement("button");
        b.className = cls;
        document.body.appendChild(b);
        const d = getComputedStyle(b).display;
        b.remove();
        return d;
      };
      return {
        mdHidden: make("xs-btn md:hidden"),
        hiddenMdFlex: make("xs-btn hidden md:inline-flex"),
        maxDeskHidden: make("xs-icon-btn max-desk:hidden"),
        plainFlexKept: make("xs-btn flex"),
        hidden: make("xs-btn hidden"),
        absolute: (() => {
          const b = document.createElement("button");
          b.className = "xs-btn absolute";
          document.body.appendChild(b);
          const p = getComputedStyle(b).position;
          b.remove();
          return p;
        })(),
        // A run-time inline hide (a toolbar's overflow pass) beats a screen's show utility.
        inlineHide: (() => {
          const b = document.createElement("button");
          b.className = "xs-btn hidden sm:inline-flex";
          b.style.display = "none";
          document.body.appendChild(b);
          const d = getComputedStyle(b).display;
          b.remove();
          return d;
        })(),
      };
    });
  await page.setViewportSize({ width: 1280, height: 800 });
  await open(page, "theme=calm-indigo&mode=light&only=button");
  const wide = await probe();
  expect(wide.mdHidden).toBe("none");
  expect(wide.hiddenMdFlex).toBe("inline-flex");
  expect(wide.maxDeskHidden).not.toBe("none");
  expect(wide.hidden).toBe("none");
  expect(wide.absolute).toBe("absolute");
  expect(wide.inlineHide).toBe("none");
  await page.setViewportSize({ width: 390, height: 800 });
  const narrow = await probe();
  expect(narrow.mdHidden).not.toBe("none");
  expect(narrow.hiddenMdFlex).toBe("none");
  expect(narrow.maxDeskHidden).toBe("none");
});
