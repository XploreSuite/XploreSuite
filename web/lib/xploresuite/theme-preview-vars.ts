// SPDX-License-Identifier: AGPL-3.0-only
//
// XploreSuite: the token values of a theme other than the one on <html>, for the theme
// picker's preview cards. xs-tokens.css keys every theme on :root[data-xs-theme][data-xs-mode]
// (contract: components/ui/theme/themes.generated.ts), so a wrapper attribute alone can't
// draw another theme. This reads the already loaded sheet (<link data-xs-tokens>) through the
// CSSOM and returns that theme's --xs-* declarations; the picker puts them on the card as
// custom properties (CSSOM style, allowed under the server's nonce CSP). Null when the sheet
// is not there or not readable: the card then shows the theme's swatches only.
import { XS_DEFAULT_THEME, type XsMode, type XsThemeId } from "@/components/ui/theme/themes.generated";

export type TokenVars = Record<string, string>;

const cache = new Map<string, TokenVars>();

function tokenSheet(doc: Document): CSSStyleSheet | null {
  for (const sheet of Array.from(doc.styleSheets)) {
    const owner = sheet.ownerNode as Element | null;
    if (owner && typeof owner.hasAttribute === "function" && owner.hasAttribute("data-xs-tokens")) return sheet as CSSStyleSheet;
  }
  return null;
}

const norm = (s: string) => s.replace(/\s+/g, "").replace(/'/g, '"');

/** Which block of the theme a selector is: its light block, its dark block, or neither. */
export function selectorBlock(selector: string, themeId: XsThemeId): "light" | "dark" | null {
  const s = norm(selector);
  const own = `:root[data-xs-theme="${themeId}"]`;
  const darkTail = (rest: string) => rest === ".dark" || rest === '[data-xs-mode="dark"]';
  if (s === own) return "light";
  if (s.startsWith(own) && darkTail(s.slice(own.length))) return "dark";
  if (themeId === XS_DEFAULT_THEME && s.startsWith(":root:not(")) {
    // the default theme: :root without any other theme id
    const rest = s.replace(/^:root(:not\(\[data-xs-theme="[a-z-]+"\]\))+/, "");
    if (rest === "") return "light";
    if (darkTail(rest)) return "dark";
  }
  return null;
}

/** The --xs-* custom properties of `themeId` in `mode`, or null when the token sheet can't be read. */
export function themeTokenVars(themeId: XsThemeId, mode: XsMode, doc: Document = document): TokenVars | null {
  const key = `${themeId}|${mode}`;
  const hit = cache.get(key);
  if (hit) return hit;
  const sheet = tokenSheet(doc);
  if (!sheet) return null;
  let rules: CSSRuleList;
  try {
    rules = sheet.cssRules;
  } catch {
    return null; // a cross-origin sheet: not readable
  }
  const light: TokenVars = {};
  const dark: TokenVars = {};
  for (const rule of Array.from(rules)) {
    // top-level style rules only: @media (system dark, reduced motion) belong to the page
    if (!("selectorText" in rule) || !("style" in rule)) continue;
    const styleRule = rule as CSSStyleRule;
    for (const selector of styleRule.selectorText.split(",")) {
      const block = selectorBlock(selector, themeId);
      if (!block) continue;
      const into = block === "light" ? light : dark;
      const style = styleRule.style;
      for (let i = 0; i < style.length; i++) {
        const prop = style.item(i);
        if (prop.startsWith("--xs-")) into[prop] = style.getPropertyValue(prop).trim();
      }
      break;
    }
  }
  if (Object.keys(light).length === 0) return null;
  const vars = mode === "dark" ? { ...light, ...dark } : light;
  cache.set(key, vars);
  return vars;
}

/** For tests: forget what was read. */
export function __resetThemePreviewVarsForTests(): void {
  cache.clear();
}
