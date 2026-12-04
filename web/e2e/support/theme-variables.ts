// SPDX-License-Identifier: AGPL-3.0-only
//
// XploreSuite e2e: which theme variables the shipped stylesheets use, and what they compute to.
// Runs in the page (pass `collectThemeVariables` to page.evaluate): it reads every stylesheet the
// page loaded, finds each `var(--name)` without a fallback whose name is a theme variable (the
// Tailwind colours --color-* and the console's shadcn names), and resolves it on <html> and <body>.
// A name that computes to "" there makes every utility that uses it fall back to its initial value
// (transparent surfaces, currentColor borders, 0 radius): the "unthemed" look.

export interface ThemeVariableReport {
  /** Theme variables the stylesheets use without a fallback. */
  used: string[];
  /** Of those, the ones that compute to "" on <html> (and <body>). */
  empty: string[];
  /** Stylesheets that could not be read (cross-origin); their variables are not checked. */
  unreadable: string[];
  /** Names declared only inside a component's own scope (not on :root), skipped. */
  scoped: string[];
  /**
   * The console's shadcn names (--background, --input, ...) used by a stray utility on a page
   * whose stylesheets do not define the console's variables at all (the console is not on it),
   * skipped. The --color-* names are always checked.
   */
  foreign: string[];
}

export function collectThemeVariables(): ThemeVariableReport {
  const THEME_NAME =
    /^--(?:color-[a-z0-9-]+|background|foreground|primary(?:-[a-z]+)?|secondary(?:-[a-z]+)?|muted(?:-[a-z]+)?|accent(?:-[a-z]+)?|destructive(?:-[a-z]+)?|border|input|ring|card(?:-[a-z]+)?|popover(?:-[a-z]+)?|radius(?:-[a-z]+)?|sidebar(?:-[a-z]+)?)$/;
  const used = new Set<string>();
  const rootDeclared = new Set<string>();
  const declared = new Set<string>();
  const unreadable: string[] = [];
  const NO_FALLBACK = /var\(\s*(--[A-Za-z0-9_-]+)\s*\)/g;
  const isRoot = (selector: string) => /(^|,)\s*(:root|:host|html)\b/.test(selector);

  const walk = (rules: CSSRuleList) => {
    for (const rule of Array.from(rules)) {
      const style = (rule as CSSStyleRule).style;
      if (style) {
        const selector = (rule as CSSStyleRule).selectorText ?? "";
        for (let i = 0; i < style.length; i++) {
          const prop = style[i];
          const value = style.getPropertyValue(prop);
          if (prop.startsWith("--")) {
            declared.add(prop);
            if (isRoot(selector)) rootDeclared.add(prop);
          }
          for (const m of value.matchAll(NO_FALLBACK)) if (THEME_NAME.test(m[1])) used.add(m[1]);
        }
      }
      const nested = (rule as CSSGroupingRule).cssRules;
      if (nested) walk(nested);
    }
  };
  for (const sheet of Array.from(document.styleSheets)) {
    let rules: CSSRuleList;
    try {
      rules = sheet.cssRules;
    } catch {
      unreadable.push(sheet.href ?? "(inline)");
      continue;
    }
    walk(rules);
  }

  const scoped: string[] = [];
  const foreign: string[] = [];
  const empty: string[] = [];
  const consoleOnPage = rootDeclared.has("--background");
  const html = getComputedStyle(document.documentElement);
  const body = getComputedStyle(document.body);
  for (const name of Array.from(used).sort()) {
    // Set only inside a component (e.g. the composer's paper colours): not a page-level theme variable.
    if (declared.has(name) && !rootDeclared.has(name)) {
      scoped.push(name);
      continue;
    }
    if (!name.startsWith("--color-") && !consoleOnPage) {
      foreign.push(name);
      continue;
    }
    if (html.getPropertyValue(name).trim() === "" || body.getPropertyValue(name).trim() === "") empty.push(name);
  }
  return { used: Array.from(used).sort(), empty, unreadable, scoped, foreign };
}
