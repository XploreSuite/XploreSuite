// SPDX-License-Identifier: AGPL-3.0-only
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  __resetThemeRuntimeForTests,
  applyTheme,
  getThemeState,
  isThemeId,
  setModePreference,
  setThemeId,
  subscribeTheme,
  type XsThemeChangeDetail,
} from "../theme-runtime";
import {
  XS_DEFAULT_THEME,
  XS_LAYOUT_ATTRS,
  XS_STORAGE_KEYS,
  XS_THEME_BOOT_SCRIPT,
  XS_THEME_EVENT,
  XS_THEME_IDS,
  XS_THEMES,
} from "../themes.generated";

const root = () => document.documentElement;

function mockSystemDark(dark: boolean) {
  const listeners: Array<() => void> = [];
  const mql = {
    matches: dark,
    media: "(prefers-color-scheme: dark)",
    addEventListener: (_: string, f: () => void) => listeners.push(f),
    removeEventListener: vi.fn(),
  };
  window.matchMedia = vi.fn().mockImplementation(() => mql) as unknown as typeof window.matchMedia;
  return {
    set(d: boolean) {
      mql.matches = d;
      listeners.forEach((f) => f());
    },
  };
}

function clearRoot() {
  const r = root();
  for (const a of ["data-xs-theme", "data-xs-mode", ...XS_LAYOUT_ATTRS]) r.removeAttribute(a);
  r.className = "";
  r.style.colorScheme = "";
}

beforeEach(() => {
  localStorage.clear();
  clearRoot();
  __resetThemeRuntimeForTests();
  mockSystemDark(false);
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe("generated theme table", () => {
  it("has the five themes with unique ids and a known default", () => {
    expect(XS_THEME_IDS).toEqual(["calm-indigo", "crisp-grid", "friendly-rounded", "bold-navy", "paper-ink"]);
    expect(new Set(XS_THEME_IDS).size).toBe(XS_THEME_IDS.length);
    expect(isThemeId(XS_DEFAULT_THEME)).toBe(true);
  });

  it("gives every theme every layout attribute and picker swatches for both modes", () => {
    for (const t of XS_THEMES) {
      expect(Object.keys(t.attrs).sort()).toEqual([...XS_LAYOUT_ATTRS].sort());
      expect(t.preview.length).toBeGreaterThan(0);
      for (const p of t.preview) {
        expect(p.light).toMatch(/^#[0-9a-f]{6}$/);
        expect(p.dark).toMatch(/^#[0-9a-f]{6}$/);
      }
    }
  });
});

describe("applyTheme", () => {
  it("applies the defaults when nothing is stored (system mode, light OS)", () => {
    const s = getThemeState();
    expect(s).toEqual({ themeId: XS_DEFAULT_THEME, preference: "system", mode: "light" });
  });

  it("sets the attributes, classes, colour scheme and storage, and fires the event", () => {
    const seen: XsThemeChangeDetail[] = [];
    const on = (e: Event) => seen.push((e as CustomEvent<XsThemeChangeDetail>).detail);
    window.addEventListener(XS_THEME_EVENT, on);
    const r = applyTheme("bold-navy", "dark");
    window.removeEventListener(XS_THEME_EVENT, on);

    expect(r).toMatchObject({ themeId: "bold-navy", preference: "dark", mode: "dark", persisted: true });
    expect(root().getAttribute("data-xs-theme")).toBe("bold-navy");
    expect(root().getAttribute("data-xs-mode")).toBe("dark");
    expect(root().getAttribute("data-xs-rail")).toBe("labelled");
    expect(root().getAttribute("data-xs-bar")).toBe("brand");
    expect(root().classList.contains("dark")).toBe(true);
    expect(root().classList.contains("light")).toBe(false);
    expect(root().style.colorScheme).toBe("dark");
    expect(localStorage.getItem(XS_STORAGE_KEYS.theme)).toBe("bold-navy");
    expect(localStorage.getItem(XS_STORAGE_KEYS.mode)).toBe("dark");
    expect(seen).toEqual([{ theme: "dark", mode: "dark", preference: "dark", themeId: "bold-navy", source: "runtime" }]);
  });

  it("does not fire again when nothing changed", () => {
    const spy = vi.fn();
    window.addEventListener(XS_THEME_EVENT, spy);
    applyTheme("paper-ink", "light");
    applyTheme("paper-ink", "light");
    window.removeEventListener(XS_THEME_EVENT, spy);
    expect(spy).toHaveBeenCalledTimes(1);
  });

  it("changes only what is given", () => {
    applyTheme("crisp-grid", "dark");
    setModePreference("light");
    expect(getThemeState()).toMatchObject({ themeId: "crisp-grid", preference: "light", mode: "light" });
    setThemeId("friendly-rounded");
    expect(getThemeState()).toMatchObject({ themeId: "friendly-rounded", preference: "light" });
    expect(root().getAttribute("data-xs-app-tiles")).toBe("colour");
    expect(root().getAttribute("data-xs-buttons")).toBe("pill");
  });

  it("falls back to the default theme for an unknown id, and ignores an unknown mode", () => {
    applyTheme("crisp-grid", "dark");
    const r = applyTheme("no-such-theme", "sepia");
    expect(r.themeId).toBe(XS_DEFAULT_THEME);
    expect(r.preference).toBe("dark");
  });

  it("ignores a corrupt stored value", () => {
    localStorage.setItem(XS_STORAGE_KEYS.theme, "<script>");
    localStorage.setItem(XS_STORAGE_KEYS.mode, "blue");
    expect(getThemeState()).toEqual({ themeId: XS_DEFAULT_THEME, preference: "system", mode: "light" });
  });

  it("follows the OS in system mode", () => {
    mockSystemDark(true);
    expect(applyTheme(undefined, "system").mode).toBe("dark");
  });

  it("still applies to the page when storage refuses the write", () => {
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new DOMException("quota", "QuotaExceededError");
    });
    const r = applyTheme("paper-ink", "dark");
    expect(r).toMatchObject({ themeId: "paper-ink", mode: "dark", persisted: false });
    expect(root().getAttribute("data-xs-theme")).toBe("paper-ink");
    expect(getThemeState().themeId).toBe("paper-ink");
  });

  it("still works when storage cannot be read", () => {
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new DOMException("denied", "SecurityError");
    });
    expect(getThemeState().themeId).toBe(XS_DEFAULT_THEME);
  });
});

describe("subscribeTheme", () => {
  it("reports changes from this runtime and from another tab, and stops after unsubscribe", () => {
    const cb = vi.fn();
    const off = subscribeTheme(cb);
    applyTheme("crisp-grid", "light");
    expect(cb).toHaveBeenLastCalledWith({ themeId: "crisp-grid", preference: "light", mode: "light" });

    // another tab changed the theme: storage holds it, a storage event arrives
    localStorage.setItem(XS_STORAGE_KEYS.theme, "paper-ink");
    window.dispatchEvent(new StorageEvent("storage", { key: XS_STORAGE_KEYS.theme }));
    expect(root().getAttribute("data-xs-theme")).toBe("paper-ink");
    expect(cb).toHaveBeenLastCalledWith(expect.objectContaining({ themeId: "paper-ink" }));

    off();
    cb.mockClear();
    applyTheme("bold-navy", "dark");
    expect(cb).not.toHaveBeenCalled();
  });

  it("re-applies when the OS switches while the preference is system", () => {
    const os = mockSystemDark(false);
    applyTheme("calm-indigo", "system");
    const off = subscribeTheme(() => {});
    os.set(true);
    expect(root().getAttribute("data-xs-mode")).toBe("dark");
    off();
  });
});

describe("XS_THEME_BOOT_SCRIPT", () => {
  it("applies the stored choice before paint, the same way as the runtime", () => {
    localStorage.setItem(XS_STORAGE_KEYS.theme, "crisp-grid");
    localStorage.setItem(XS_STORAGE_KEYS.mode, "dark");
    new Function(XS_THEME_BOOT_SCRIPT)();
    expect(root().getAttribute("data-xs-theme")).toBe("crisp-grid");
    expect(root().getAttribute("data-xs-mode")).toBe("dark");
    expect(root().getAttribute("data-xs-bar")).toBe("inverse");
    expect(root().classList.contains("dark")).toBe(true);
  });

  it("falls back to the default theme and the OS mode for missing or corrupt values", () => {
    localStorage.setItem(XS_STORAGE_KEYS.theme, "__proto__");
    mockSystemDark(true);
    new Function(XS_THEME_BOOT_SCRIPT)();
    expect(root().getAttribute("data-xs-theme")).toBe(XS_DEFAULT_THEME);
    expect(root().getAttribute("data-xs-mode")).toBe("dark");
  });

  it("never throws, even without storage", () => {
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new Error("blocked");
    });
    expect(() => new Function(XS_THEME_BOOT_SCRIPT)()).not.toThrow();
    expect(root().getAttribute("data-xs-theme")).toBe(XS_DEFAULT_THEME);
  });
});
