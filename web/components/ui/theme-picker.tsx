// SPDX-License-Identifier: AGPL-3.0-only
"use client";
//
// XploreSuite ThemePicker: Settings › Appearance. One card per theme in a radio group, each with a
// LIVE preview drawn by that theme itself (a nested `.xs-scope[data-xs-theme][data-xs-mode]` carries
// its tokens: mini top bar, rail, list rows with a selected row, primary button), the theme name in
// Sora and its UI font; the selected card has the --xs-c-on border, ring and a check. Under it, Light /
// Dark / System as a SegmentedControl. While the organisation sets the theme the cards are read-only
// and say "Set by your organisation". Look: styles/brand.css .xs-tpick / .xs-tcard / .xs-tthumb.
//
// Two ways to use it:
//
//   Uncontrolled (no `value` / `mode`): the picker IS the switch. It reads the one theme runtime
//   (./theme/theme-runtime: getThemeState, subscribeTheme) and every pick calls it (setThemeId,
//   setModePreference), which applies the theme to <html> at once, persists it and fires
//   'xs-themechange'; other tabs, the shared bar and the office editor follow.
//     <ThemePicker onValueChange={(id, prev) => toast(…, { undo: () => setThemeId(prev) })} />
//
//   Controlled (`value` and/or `mode` given): the owner applies the choice (e.g. a store that also
//   syncs it to the account and honours the organisation lock) and passes the new value back.
//     <ThemePicker value={themeId} onValueChange={choose} mode={pref} onModeChange={setPref}
//                  locked={org.locked} lockedReason="Set by your organisation" />
//   `applyToDocument` overrides the default (true uncontrolled, false controlled).
//
// Keyboard: one tab stop on the checked card; arrow keys move and pick (Left / Right swap in RTL),
// Home / End. Locked: arrows move focus only. The previews draw in `previewMode`, by default the mode
// shown now (System resolved through the OS).
import * as React from "react";
import { Check, Lock, Monitor, Moon, Sun } from "@/components/icons";
import { cn } from "@/lib/cn";
import { SegmentedControl } from "@/components/ui/segmented-control";
import {
  getThemeState,
  resolveMode,
  setModePreference,
  setThemeId,
  subscribeTheme,
  type XsMode,
  type XsModePreference,
  type XsThemeId,
  type XsThemeInfo,
} from "@/components/ui/theme/theme-runtime";
import { XS_DEFAULT_THEME, XS_THEMES } from "@/components/ui/theme/themes.generated";

export interface ThemePickerLabels {
  themes: string;
  mode: string;
  light: string;
  dark: string;
  system: string;
  /** Under the font name: what the headings use. */
  headings: string;
  locked: string;
}

export const THEME_PICKER_LABELS_EN: ThemePickerLabels = {
  themes: "Theme",
  mode: "Mode",
  light: "Light",
  dark: "Dark",
  system: "System",
  headings: "Sora headings",
  locked: "Set by your organisation",
};

export interface ThemePickerProps extends Omit<React.HTMLAttributes<HTMLDivElement>, "defaultValue" | "onChange"> {
  value?: XsThemeId;
  defaultValue?: XsThemeId;
  /** A theme was picked; `previous` is the one before (for an Undo). */
  onValueChange?: (id: XsThemeId, previous: XsThemeId) => void;
  mode?: XsModePreference;
  defaultMode?: XsModePreference;
  onModeChange?: (mode: XsModePreference, previous: XsModePreference) => void;
  /** Call the theme runtime on a pick (default: true uncontrolled, false controlled). */
  applyToDocument?: boolean;
  /** The mode the previews are drawn in (default: the shown mode). */
  previewMode?: XsMode;
  /** Hide the Light / Dark / System control (a page that shows it elsewhere). */
  hideMode?: boolean;
  /** The organisation sets the theme: cards read-only, the note shown. */
  locked?: boolean;
  /** The note while locked (default "Set by your organisation"). */
  lockedReason?: React.ReactNode;
  /** Locked also fixes the mode. */
  modeLocked?: boolean;
  themes?: ReadonlyArray<XsThemeInfo>;
  labels?: Partial<ThemePickerLabels>;
}

function useSystemDark(): boolean {
  const [dark, setDark] = React.useState(false);
  React.useEffect(() => {
    if (typeof window.matchMedia !== "function") return;
    const mql = window.matchMedia("(prefers-color-scheme: dark)");
    setDark(mql.matches);
    const on = () => setDark(mql.matches);
    mql.addEventListener?.("change", on);
    return () => mql.removeEventListener?.("change", on);
  }, []);
  return dark;
}

/** The theme's own preview: its tokens on a nested scope. */
export function ThemePreview({ info, mode, className }: { info: XsThemeInfo; mode: XsMode; className?: string }) {
  return (
    <span
      className={cn("xs-tthumb xs-scope", className)}
      data-xs-theme={info.id}
      data-xs-mode={mode}
      {...info.attrs}
      aria-hidden="true"
    >
      <span className="xs-tthumb-top">
        <i className="m" />
        <i className="w" />
        <i className="s" />
      </span>
      <span className="xs-tthumb-rail">
        <i data-on="" />
        <i />
        <i />
        <i />
      </span>
      <span className="xs-tthumb-main">
        {[0, 1, 2].map((r) => (
          <span key={r} className="row" data-sel={r === 0 ? "" : undefined}>
            <i className="a" />
            <i className="t" />
            <i className="t" />
          </span>
        ))}
        <i className="b" />
      </span>
    </span>
  );
}

/** Settings › Appearance: theme cards and Light / Dark / System. See the file header. */
export const ThemePicker = React.forwardRef<HTMLDivElement, ThemePickerProps>(
  (
    {
      value,
      defaultValue,
      onValueChange,
      mode,
      defaultMode,
      onModeChange,
      applyToDocument,
      previewMode,
      hideMode,
      locked,
      lockedReason,
      modeLocked,
      themes = XS_THEMES,
      labels: labelsIn,
      className,
      ...rest
    },
    ref,
  ) => {
    const labels = { ...THEME_PICKER_LABELS_EN, ...labelsIn };
    const themeControlled = value !== undefined;
    const modeControlled = mode !== undefined;
    const apply = applyToDocument ?? !(themeControlled || modeControlled);
    const [innerTheme, setInnerTheme] = React.useState<XsThemeId>(defaultValue ?? XS_DEFAULT_THEME);
    const [innerMode, setInnerMode] = React.useState<XsModePreference>(defaultMode ?? "system");
    const systemDark = useSystemDark();
    const groupId = React.useId();
    const refs = React.useRef<Array<HTMLButtonElement | null>>([]);

    // Uncontrolled and applying: follow the runtime (this tab, other tabs, the shared bar's toggle).
    React.useEffect(() => {
      if (!apply) return;
      const sync = () => {
        const s = getThemeState();
        if (!themeControlled && defaultValue === undefined) setInnerTheme(s.themeId);
        if (!modeControlled && defaultMode === undefined) setInnerMode(s.preference);
      };
      sync();
      return subscribeTheme(sync);
    }, [apply, themeControlled, modeControlled, defaultValue, defaultMode]);

    const themeId = themeControlled ? value! : innerTheme;
    const pref = modeControlled ? mode! : innerMode;
    const shownMode: XsMode = previewMode ?? (pref === "system" ? (systemDark ? "dark" : "light") : resolveMode(pref));

    const pickTheme = (id: XsThemeId) => {
      if (locked || id === themeId) return;
      const prev = themeId;
      if (!themeControlled) setInnerTheme(id);
      if (apply) setThemeId(id);
      onValueChange?.(id, prev);
    };
    const pickMode = (p: XsModePreference) => {
      if (modeLocked || p === pref) return;
      const prev = pref;
      if (!modeControlled) setInnerMode(p);
      if (apply) setModePreference(p);
      onModeChange?.(p, prev);
    };

    const onKeyDown = (e: React.KeyboardEvent<HTMLButtonElement>, index: number) => {
      const rtl = getComputedStyle(e.currentTarget).direction === "rtl";
      const last = themes.length - 1;
      let next: number | null = null;
      if (e.key === "ArrowDown" || e.key === (rtl ? "ArrowLeft" : "ArrowRight")) next = index === last ? 0 : index + 1;
      else if (e.key === "ArrowUp" || e.key === (rtl ? "ArrowRight" : "ArrowLeft")) next = index === 0 ? last : index - 1;
      else if (e.key === "Home") next = 0;
      else if (e.key === "End") next = last;
      else if (e.key === " " || e.key === "Enter") {
        e.preventDefault();
        pickTheme(themes[index].id);
        return;
      }
      if (next === null) return;
      e.preventDefault();
      refs.current[next]?.focus();
      pickTheme(themes[next].id);
    };

    const checkedIndex = Math.max(0, themes.findIndex((t) => t.id === themeId));

    return (
      <div ref={ref} data-slot="theme-picker" className={cn("xs-tpick", className)} {...rest}>
        {locked && (
          <p className="xs-tpick-lock" role="note">
            <Lock className="xs-ic" aria-hidden="true" />
            <span>{lockedReason ?? labels.locked}</span>
          </p>
        )}
        <div role="radiogroup" aria-label={labels.themes} aria-disabled={locked || undefined} className="xs-tpick-cards">
          {themes.map((info, i) => {
            const checked = info.id === themeId;
            return (
              <button
                key={info.id}
                ref={(el) => {
                  refs.current[i] = el;
                }}
                type="button"
                role="radio"
                aria-checked={checked}
                aria-disabled={locked || undefined}
                aria-describedby={`${groupId}-${info.id}`}
                tabIndex={i === checkedIndex ? 0 : -1}
                data-theme-id={info.id}
                className="xs-tcard"
                onClick={() => pickTheme(info.id)}
                onKeyDown={(e) => onKeyDown(e, i)}
              >
                <ThemePreview info={info} mode={shownMode} />
                <span className="xs-tname">
                  <span>{info.name}</span>
                  {checked ? <Check className="xs-ic" aria-hidden="true" /> : null}
                </span>
                <span className="xs-tfont" id={`${groupId}-${info.id}`} style={{ fontFamily: info.fonts.uiStack }}>
                  {info.fonts.ui} · {labels.headings}
                </span>
              </button>
            );
          })}
        </div>
        {!hideMode && (
          <div className="xs-tpick-row">
            <span className="xs-tpick-label" id={`${groupId}-mode`}>
              {labels.mode}
            </span>
            <SegmentedControl<XsModePreference>
              aria-labelledby={`${groupId}-mode`}
              value={pref}
              onValueChange={pickMode}
              disabled={modeLocked}
              options={[
                { value: "light", label: labels.light, icon: <Sun className="xs-ic" aria-hidden="true" /> },
                { value: "dark", label: labels.dark, icon: <Moon className="xs-ic" aria-hidden="true" /> },
                { value: "system", label: labels.system, icon: <Monitor className="xs-ic" aria-hidden="true" /> },
              ]}
            />
          </div>
        )}
      </div>
    );
  },
);
ThemePicker.displayName = "ThemePicker";
