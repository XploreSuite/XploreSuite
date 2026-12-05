// SPDX-License-Identifier: AGPL-3.0-only
"use client";
//
// The component gallery. Single view: every section in one theme x mode (chosen in the header).
// Matrix view: every section in all ten theme x mode combinations side by side. Each cell is a
// theme scope (.xs-scope + data-xs-theme + data-xs-mode, tokens from styles/tokens.generated.css),
// so the page itself never changes the app's own theme. The header controls are library components.
//
// URL parameters (also used by the Playwright snapshots and the static export):
//   ?theme=<id>&mode=light|dark   the single view's scope      ?view=matrix   the matrix
//   ?only=<section id>[,<id>...]  just those sections
import { Text } from "../text";
import * as React from "react";
import { XS_THEMES, type XsMode, type XsThemeId } from "@/components/ui/theme/themes.generated";
import { GALLERY_SECTIONS } from "./sections";
import type { GallerySection } from "./types";
import "./gallery.css";

type View = "single" | "matrix";

function readParams(): { theme: XsThemeId; mode: XsMode; view: View; only: string[] | null } {
  const p = typeof window === "undefined" ? new URLSearchParams() : new URLSearchParams(window.location.search);
  const theme = (XS_THEMES.find((t) => t.id === p.get("theme"))?.id ?? "calm-indigo") as XsThemeId;
  const mode: XsMode = p.get("mode") === "dark" ? "dark" : "light";
  const view: View = p.get("view") === "matrix" ? "matrix" : "single";
  const only = p.get("only") ? p.get("only")!.split(",").filter(Boolean) : null;
  return { theme, mode, view, only };
}

function themeAttrs(id: XsThemeId, mode: XsMode) {
  const info = XS_THEMES.find((t) => t.id === id)!;
  return { "data-xs-theme": id, "data-xs-mode": mode, ...info.attrs } as Record<string, string>;
}

function Cell({ section, theme, mode, label }: { section: GallerySection; theme: XsThemeId; mode: XsMode; label?: string }) {
  const { Demo } = section;
  return (
    <div className="xs-gal-cell" data-cell={`${section.id}--${theme}--${mode}`}>
      {label ? (
        <div className="xs-gal-cell-label">
          <span>{label}</span>
          <span>{mode}</span>
        </div>
      ) : null}
      <div className={`xs-scope ${mode}`} {...themeAttrs(theme, mode)}>
        <Demo />
      </div>
    </div>
  );
}

const DEFAULTS = { theme: "calm-indigo" as XsThemeId, mode: "light" as XsMode, view: "single" as View, only: null as string[] | null };

export function Gallery() {
  // The URL is read after mount (the server render has no URL parameters; reading them during
  // hydration would make the first client render differ from the server's).
  const [state, setState] = React.useState(DEFAULTS);
  const [ready, setReady] = React.useState(false);
  React.useEffect(() => {
    setState(readParams());
    setReady(true);
  }, []);
  React.useEffect(() => {
    if (!ready) return;
    const p = new URLSearchParams(window.location.search);
    p.set("theme", state.theme);
    p.set("mode", state.mode);
    if (state.view === "matrix") p.set("view", "matrix");
    else p.delete("view");
    window.history.replaceState(null, "", `${window.location.pathname}?${p.toString()}`);
  }, [ready, state.theme, state.mode, state.view]);

  const sections = state.only ? GALLERY_SECTIONS.filter((s) => state.only!.includes(s.id)) : GALLERY_SECTIONS;
  const groups = Array.from(new Set(sections.map((s) => s.group)));
  const variants = sections.reduce((n, s) => n + s.variants, 0);

  return (
    <div className={`xs-gal xs-scope ${state.mode}`} {...themeAttrs(state.theme, state.mode)} data-view={state.view} data-gallery-ready={ready ? "" : undefined}>
      <header className="xs-gal-head">
        <h1>XploreSuite components</h1>
        <Text size="xs" tone="muted">
          {sections.length} components · {variants} variants
        </Text>
        <label className="xs-field" style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
          <span className="xs-label">Theme</span>
          <span className="xs-select-native">
            <select
              className="xs-input"
              data-size="sm"
              aria-label="Theme"
              value={state.theme}
              onChange={(e) => setState((s) => ({ ...s, theme: e.target.value as XsThemeId }))}
            >
              {XS_THEMES.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name}
                </option>
              ))}
            </select>
            <svg className="xs-ic" viewBox="0 0 24 24" aria-hidden="true">
              <path d="M6 9l6 6 6-6" />
            </svg>
          </span>
        </label>
        <div className="xs-btn-group" data-attached="" role="group" aria-label="Mode">
          {(["light", "dark"] as const).map((m) => (
            <button
              key={m}
              type="button"
              className="xs-btn"
              data-variant={state.mode === m ? "primary" : "secondary"}
              data-size="sm"
              aria-pressed={state.mode === m}
              onClick={() => setState((s) => ({ ...s, mode: m }))}
            >
              {m === "light" ? "Light" : "Dark"}
            </button>
          ))}
        </div>
        <div className="xs-btn-group" data-attached="" role="group" aria-label="View">
          {(["single", "matrix"] as const).map((v) => (
            <button
              key={v}
              type="button"
              className="xs-btn"
              data-variant={state.view === v ? "primary" : "secondary"}
              data-size="sm"
              aria-pressed={state.view === v}
              onClick={() => setState((s) => ({ ...s, view: v }))}
            >
              {v === "single" ? "One theme" : "All 10"}
            </button>
          ))}
        </div>
      </header>
      <div className="xs-gal-body">
        <nav className="xs-gal-toc" aria-label="Components">
          {groups.map((g) => (
            <React.Fragment key={g}>
              <h2>{g}</h2>
              {sections
                .filter((s) => s.group === g)
                .map((s) => (
                  <a key={s.id} href={`#${s.id}`}>
                    {s.title}
                  </a>
                ))}
            </React.Fragment>
          ))}
        </nav>
        <main className="xs-gal-main">
          {sections.map((s) => (
            <section key={s.id} id={s.id} className="xs-gal-section" data-wide={s.wide ? "" : undefined} aria-labelledby={`${s.id}-h`}>
              <header>
                <h2 id={`${s.id}-h`}>{s.title}</h2>
                {s.description ? <p>{s.description}</p> : null}
              </header>
              <div className="xs-gal-cells">
                {state.view === "single" ? (
                  <Cell section={s} theme={state.theme} mode={state.mode} />
                ) : (
                  XS_THEMES.flatMap((t) =>
                    (["light", "dark"] as const).map((m) => <Cell key={`${t.id}-${m}`} section={s} theme={t.id} mode={m} label={t.name} />),
                  )
                )}
              </div>
            </section>
          ))}
        </main>
      </div>
    </div>
  );
}
