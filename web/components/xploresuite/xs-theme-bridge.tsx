"use client";
// SPDX-License-Identifier: AGPL-3.0-only
//
// XploreSuite: starts the one theme of the product on every page of the web app
// (the mail, calendar, contacts and files apps, the admin console, the sign-in page).
//   - The light/dark preference: lib/xploresuite/color-mode keeps it ('xs-theme' and its
//     stamp), for the shared bar's toggle (xs-shell.js), Settings > Appearance and the account
//     sync alike; Bulwark's theme store mirrors it. Starting it here listens for the bar's
//     toggle, other tabs and the OS mode under 'system', on pages that do not mount the theme
//     provider too.
//   - Which of the five themes, the organisation default or lock, the user's devices in step:
//     stores/xs-theme-store, which also syncs the light/dark preference with the account.
import { useEffect } from "react";
import { startColorMode } from "@/lib/xploresuite/color-mode";
import { startXsThemeSync } from "@/stores/xs-theme-store";

export function XsThemeBridge() {
  useEffect(() => {
    startColorMode();
    startXsThemeSync();
  }, []);
  return null;
}
