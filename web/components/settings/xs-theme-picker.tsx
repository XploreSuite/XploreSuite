// SPDX-License-Identifier: AGPL-3.0-only
"use client";
//
// XploreSuite: Settings > Appearance > Theme. One card per theme (brand/brand.json themes[]),
// each a small mock (top bar, app rail, a button, list rows) drawn with that theme's own
// tokens in the mode shown now; picking one applies it at once (no reload), keeps it for the
// pre-paint script and syncs it to the user's other devices (stores/xs-theme-store). While
// the organisation locks the theme the cards are read-only and say why.
import { useEffect, useMemo, useRef, useState, type CSSProperties, type KeyboardEvent } from "react";
import { useTranslations } from "next-intl";
import { Check, Lock } from "@/components/icons";
import { getThemeState, subscribeTheme, type XsMode } from "@/components/ui/theme/theme-runtime";
import { XS_THEMES, type XsThemeId, type XsThemeInfo } from "@/components/ui/theme/themes.generated";
import { themeTokenVars } from "@/lib/xploresuite/theme-preview-vars";
import { useXsThemeStore } from "@/stores/xs-theme-store";
import { cn } from "@/lib/cn";

const kebab = (key: string) => key.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`);

/** The card's custom properties: the theme's tokens, or its picker swatches when the sheet can't be read. */
function previewStyle(info: XsThemeInfo, mode: XsMode): CSSProperties {
  const vars = themeTokenVars(info.id, mode);
  if (vars) return vars as CSSProperties;
  const style: Record<string, string> = {};
  for (const swatch of info.preview) style[`--xs-c-${kebab(swatch.key)}`] = mode === "dark" ? swatch.dark : swatch.light;
  return style as CSSProperties;
}

function useShownMode(): XsMode {
  const [mode, setMode] = useState<XsMode>("light");
  useEffect(() => {
    setMode(getThemeState().mode);
    return subscribeTheme((state) => setMode(state.mode));
  }, []);
  return mode;
}

function ThemeMock({ info }: { info: XsThemeInfo }) {
  const labelled = info.layout.rail === "labelled";
  const colourTiles = info.layout.appTiles === "colour";
  const tiles = ["indigo", "red", "green", "saffron"];
  return (
    <div
      aria-hidden="true"
      className="flex h-28 flex-col overflow-hidden border-b border-(--xs-c-border) bg-(--xs-c-bg) text-(--xs-c-text) [font-family:var(--xs-font-ui)]"
    >
      <div className="flex h-5 shrink-0 items-center gap-1 border-b border-(--xs-c-top-border) bg-(--xs-c-top-bg) px-2">
        <span className="h-1.5 w-8 rounded-full bg-(--xs-c-top-fg) opacity-80" />
        <span className="ms-auto h-2.5 w-14 rounded-(--xs-r-search) bg-(--xs-c-search-bg)" />
      </div>
      <div className="flex min-h-0 flex-1">
        <div className={cn("flex shrink-0 flex-col gap-1 border-e border-(--xs-c-rail-border) bg-(--xs-c-rail-bg) p-1", labelled ? "w-12" : "w-6")}>
          {tiles.map((tile, i) => (
            <div key={tile} className="flex items-center gap-1">
              <span
                className={cn("size-3.5 shrink-0 rounded-(--xs-r-control)", i === 0 && !colourTiles && "bg-(--xs-c-rail-act-bg)")}
                style={colourTiles ? { background: `var(--xs-c-app-${tile})` } : i === 0 ? undefined : { background: "var(--xs-c-rail-hover)" }}
              />
              {labelled && <span className="h-1 flex-1 rounded-full bg-(--xs-c-rail-fg) opacity-60" />}
            </div>
          ))}
        </div>
        <div className="flex min-w-0 flex-1 flex-col gap-1 bg-(--xs-c-surface) p-1.5">
          <span className="h-4 w-14 rounded-(--xs-r-btn) bg-(--xs-c-primary)" />
          {[0, 1, 2].map((row) => (
            <div
              key={row}
              className={cn(
                "flex items-center gap-1 rounded-(--xs-r-row) px-1 py-0.5",
                row === 0 && "bg-(--xs-c-sel)",
                row === 0 && info.layout.selectionMark === "bar" && "border-s-2 border-(--xs-c-primary)"
              )}
            >
              <span className="size-2.5 shrink-0 rounded-full bg-(--xs-c-avatar-bg)" />
              <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                <span className="h-1 w-3/4 rounded-full bg-(--xs-c-text) opacity-80" />
                <span className="h-1 w-1/2 rounded-full bg-(--xs-c-muted) opacity-70" />
              </span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

export function XsThemePicker() {
  const t = useTranslations("xs_appearance");
  const mode = useShownMode();
  const { themeId, userThemeId, locked, org, chooseTheme, clearChoice } = useXsThemeStore();
  const refs = useRef<Array<HTMLButtonElement | null>>([]);
  const styles = useMemo(() => new Map(XS_THEMES.map((info) => [info.id, previewStyle(info, mode)])), [mode]);
  const orgThemeName = org.defaultTheme ? XS_THEMES.find((x) => x.id === org.defaultTheme)?.name : undefined;

  const pick = (id: XsThemeId) => {
    if (!locked) chooseTheme(id);
  };

  // A radio group: one tab stop; arrow keys move and pick (Left/Right swapped in RTL), Home/End.
  const onKeyDown = (e: KeyboardEvent<HTMLButtonElement>, index: number) => {
    const rtl = getComputedStyle(e.currentTarget).direction === "rtl";
    const last = XS_THEMES.length - 1;
    let next: number | null = null;
    if (e.key === "ArrowDown" || e.key === (rtl ? "ArrowLeft" : "ArrowRight")) next = index === last ? 0 : index + 1;
    else if (e.key === "ArrowUp" || e.key === (rtl ? "ArrowRight" : "ArrowLeft")) next = index === 0 ? last : index - 1;
    else if (e.key === "Home") next = 0;
    else if (e.key === "End") next = last;
    if (next === null) return;
    e.preventDefault();
    refs.current[next]?.focus();
    pick(XS_THEMES[next].id);
  };

  return (
    <div className="space-y-3" data-testid="xs-theme-picker">
      {locked && (
        <p role="note" className="flex items-start gap-2 rounded-(--xs-r-card) bg-(--xs-c-surface2) p-3 text-sm text-(--xs-c-text)">
          <Lock className="mt-0.5 size-4 shrink-0 text-(--xs-c-muted)" aria-hidden="true" />
          {t("locked_note", { theme: orgThemeName ?? "" })}
        </p>
      )}
      <div
        role="radiogroup"
        aria-label={t("picker_label")}
        aria-disabled={locked || undefined}
        className="grid grid-cols-[repeat(auto-fill,minmax(11rem,1fr))] gap-3"
      >
        {XS_THEMES.map((info, index) => {
          const selected = info.id === themeId;
          return (
            <button
              key={info.id}
              ref={(el) => {
                refs.current[index] = el;
              }}
              type="button"
              role="radio"
              aria-checked={selected}
              aria-disabled={locked || undefined}
              aria-describedby={`xs-theme-desc-${info.id}`}
              tabIndex={selected ? 0 : -1}
              data-theme-id={info.id}
              onClick={() => pick(info.id)}
              onKeyDown={(e) => onKeyDown(e, index)}
              className={cn(
                "group relative overflow-hidden rounded-(--xs-r-card) border-2 bg-(--xs-c-surface) text-start",
                "transition-[border-color,box-shadow] duration-(--xs-dur-fast) ease-(--xs-ease-standard)",
                "outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-(--xs-c-focus)",
                selected ? "border-(--xs-c-primary)" : "border-(--xs-c-border) hover:border-(--xs-c-ctrl)",
                locked && !selected && "cursor-not-allowed opacity-60"
              )}
            >
              <span className="block" style={styles.get(info.id)}>
                <ThemeMock info={info} />
              </span>
              <span className="flex items-start gap-2 p-2.5">
                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-medium text-(--xs-c-text)">{info.name}</span>
                  <span id={`xs-theme-desc-${info.id}`} className="line-clamp-2 block text-xs text-(--xs-c-muted)">
                    {info.description}
                  </span>
                </span>
                {selected && <Check className="size-4 shrink-0 text-(--xs-c-primary)" aria-hidden="true" />}
              </span>
            </button>
          );
        })}
      </div>
      {!locked && userThemeId && org.defaultTheme && userThemeId !== org.defaultTheme && (
        <button
          type="button"
          onClick={clearChoice}
          className="text-sm text-(--xs-c-link) underline-offset-4 hover:underline outline-none focus-visible:outline-2 focus-visible:outline-(--xs-c-focus)"
        >
          {t("use_org_default", { theme: orgThemeName ?? "" })}
        </button>
      )}
      <p className="text-xs text-(--xs-c-muted)" aria-live="polite">
        {t("synced_hint")}
      </p>
    </div>
  );
}
