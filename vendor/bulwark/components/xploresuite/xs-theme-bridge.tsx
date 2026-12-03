"use client";
// SPDX-License-Identifier: AGPL-3.0-only
//
// XploreSuite: one light/dark preference for the whole product. The shared bar
// (xs-shell.js) keeps it in localStorage 'xs-theme' ('system' by default |
// 'light' | 'dark'), sets html.dark / html.light and fires 'xs-themechange'.
// This keeps Bulwark's own theme store (persisted as 'theme-storage') in step
// both ways:
//   - on load and on every 'xs-themechange' (the bar's toggle, another tab, the
//     system switching while on 'system'): Bulwark takes the product preference;
//   - when Bulwark's Settings > Appearance changes the mode: the product
//     preference follows, through the shell when it is there.
import { useEffect } from "react";
import { useThemeStore } from "@/stores/theme-store";

type Pref = "light" | "dark" | "system";
const KEY = "xs-theme";

type Shell = { setThemePreference?: (p: Pref) => void };

function readPref(): Pref {
  try {
    const v = localStorage.getItem(KEY);
    if (v === "light" || v === "dark" || v === "system") return v;
  } catch { /* storage unavailable */ }
  return "system";
}

function writePref(p: Pref): void {
  const shell = (window as { XploreSuiteShell?: Shell }).XploreSuiteShell;
  if (shell?.setThemePreference) shell.setThemePreference(p);
  else {
    try { localStorage.setItem(KEY, p); } catch { /* storage unavailable */ }
  }
}

export function XsThemeBridge() {
  useEffect(() => {
    const store = useThemeStore;
    const follow = (p: Pref) => {
      if (store.getState().theme !== p) store.getState().setTheme(p, { chosen: p !== "system" });
    };
    follow(readPref());
    const onShell = (e: Event) => {
      const pref = (e as CustomEvent<{ preference?: Pref }>).detail?.preference;
      follow(pref === "light" || pref === "dark" || pref === "system" ? pref : readPref());
    };
    window.addEventListener("xs-themechange", onShell);
    const unsubscribe = store.subscribe((state, prev) => {
      if (state.theme !== prev.theme && state.theme !== readPref()) writePref(state.theme);
    });
    return () => {
      window.removeEventListener("xs-themechange", onShell);
      unsubscribe();
    };
  }, []);
  return null;
}
