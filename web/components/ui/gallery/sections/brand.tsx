// SPDX-License-Identifier: AGPL-3.0-only
// Gallery sections: brand (Logo, ThemePicker). The picker here is controlled and does not touch the
// page's theme (applyToDocument false); in Settings it drives the theme runtime.
"use client";
import * as React from "react";
import { Logo } from "../../logo";
import { ThemePicker } from "../../theme-picker";
import type { XsModePreference, XsThemeId } from "../../theme/theme-runtime";
import { Specimen, Specimens } from "../demo";
import type { GallerySection } from "../types";

/** The top bar's colours around a specimen (the mock's .top). */
function TopBar({ children }: { children: React.ReactNode }) {
  return (
    <div
      style={{
        display: "flex",
        alignItems: "center",
        gap: 10,
        minHeight: "var(--xs-top-h)",
        padding: "0 12px",
        background: "var(--xs-c-top-bg)",
        color: "var(--xs-c-top-fg)",
        borderBottom: "1px solid var(--xs-c-top-border)",
        borderRadius: "var(--xs-r-control)",
        minWidth: 300,
      }}
    >
      {children}
    </div>
  );
}

function LogoDemo() {
  return (
    <Specimens>
      <Specimen label="In the top bar (the mock's .brand)" wide>
        <TopBar>
          <Logo surface="top" />
        </TopBar>
      </Specimen>
      <Specimen label="Sizes sm · md · lg · xl">
        <div style={{ display: "flex", flexDirection: "column", gap: 14, alignItems: "flex-start" }}>
          <Logo size="sm" />
          <Logo size="md" />
          <Logo size="lg" />
          <Logo size="xl" />
        </div>
      </Specimen>
      <Specimen label="Mark only · with an area · as a link (focus)">
        <div style={{ display: "flex", flexDirection: "column", gap: 14, alignItems: "flex-start" }}>
          <div style={{ display: "flex", gap: 12, alignItems: "center" }}>
            <Logo markOnly size="sm" />
            <Logo markOnly />
            <Logo markOnly size="lg" />
          </div>
          <TopBar>
            <Logo surface="top" product="Admin" />
          </TopBar>
          <Logo href="#home" className="xs-gal-focus" />
        </div>
      </Specimen>
    </Specimens>
  );
}

function ThemePickerDemo() {
  const [theme, setTheme] = React.useState<XsThemeId>("calm-indigo");
  const [mode, setMode] = React.useState<XsModePreference>("system");
  return (
    <Specimens>
      <Specimen label="Five themes, the selected one checked; Light · Dark · System" wide>
        <ThemePicker value={theme} onValueChange={setTheme} mode={mode} onModeChange={setMode} applyToDocument={false} previewMode="light" />
      </Specimen>
      <Specimen label="Previews in dark" wide>
        <ThemePicker value="bold-navy" mode="dark" applyToDocument={false} previewMode="dark" hideMode />
      </Specimen>
      <Specimen label="Set by your organisation (locked)" wide>
        <ThemePicker value="paper-ink" mode="light" applyToDocument={false} previewMode="light" locked modeLocked />
      </Specimen>
    </Specimens>
  );
}

export const sections: GallerySection[] = [
  { id: "logo", title: "Logo", group: "Brand", description: "Mark 141 and the live Sora wordmark; four sizes, mark only, top-bar colours, an area, a link.", variants: 9, Demo: LogoDemo },
  { id: "theme-picker", title: "ThemePicker", group: "Brand", description: "Settings › Appearance: live theme previews in a radio group, mode switch, organisation lock.", variants: 4, Demo: ThemePickerDemo, wide: true },
];
