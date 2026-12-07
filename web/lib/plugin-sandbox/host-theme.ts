// Theme bridge for plugin slot iframes.
//
// Slot iframes run with an opaque ("null") origin, so they can't load the
// host's globals.css or web fonts cross-origin (see sandbox-document.ts).
// The result: plugin slot UIs fall back to the UA default serif font and have
// no knowledge of the host's light/dark (or custom) theme.
//
// To fix that without any cross-origin asset fetch, the host snapshots the
// *resolved* theme — the computed `--color-*` token values, the resolved
// font-family (which is a pure system-font stack, so no fetch is needed), and
// whether dark mode is active — and ships it across the postMessage bridge.
// The sandbox runtime replays the snapshot as an injected <style> block plus a
// `.dark` class, so every plugin slot inherits the app font and can react to
// theme changes by reading `var(--color-*)`.

/** A replayable description of the host's currently resolved theme. */
export interface ThemeSnapshot {
  /** Whether the host has dark mode active (`.dark` on <html>). */
  dark: boolean;
  /** Resolved font-family stack (system fonts only — safe to replay verbatim). */
  fontFamily: string;
  /** Resolved values for each mirrored CSS custom property. */
  vars: Record<string, string>;
}

// CSS custom properties mirrored into plugin slots. Kept in sync with the
// `:root` token block in app/globals.css. Both the colour tokens (the stable
// theming API surface) and the tier-2 typography/density tokens are included so
// plugins can match the host's metrics, not just its colours.
const THEME_TOKENS: readonly string[] = [
  '--color-border',
  '--color-input',
  '--color-ring',
  '--color-background',
  '--color-foreground',
  '--color-primary',
  '--color-primary-foreground',
  '--color-secondary',
  '--color-secondary-foreground',
  '--color-muted',
  '--color-muted-foreground',
  '--color-accent',
  '--color-accent-foreground',
  '--color-destructive',
  '--color-destructive-foreground',
  '--color-popover',
  '--color-popover-foreground',
  '--color-sidebar',
  '--color-sidebar-foreground',
  '--color-sidebar-border',
  '--color-sidebar-accent',
  '--color-sidebar-accent-foreground',
  '--color-card',
  '--color-card-foreground',
  '--color-success',
  '--color-success-foreground',
  '--color-warning',
  '--color-warning-foreground',
  '--color-info',
  '--color-info-foreground',
  '--color-selection',
  '--color-selection-foreground',
  '--color-unread',
  '--color-chart-1',
  '--color-chart-2',
  '--color-chart-3',
  '--color-chart-4',
  '--color-chart-5',
  '--font-size-base',
  '--list-item-height',
  '--transition-duration',
  '--density-item-py',
  '--density-item-gap',
  '--density-header-py',
  '--density-card-p',
  '--density-sidebar-py',
  '--touch-row-min-h',
  // XploreSuite: the kit's Button, Input, Switch, Select and empty state are the app's (components/ui),
  // styled only with --xs-* theme tokens. Without these a kit button in a frame has no fill, border or shape.
  '--xs-c-primary',
  '--xs-c-on-primary',
  '--xs-c-primary-hover',
  '--xs-c-sec-bg',
  '--xs-c-sec-text',
  '--xs-c-hover',
  '--xs-c-ctrl',
  '--xs-c-surface',
  '--xs-c-text',
  '--xs-c-muted',
  '--xs-c-border',
  '--xs-c-link',
  '--xs-c-bad-fg',
  '--xs-c-bad-bg',
  '--xs-c-input-bg',
  '--xs-c-search-bg',
  '--xs-c-focus',
  '--xs-c-focus-halo',
  '--xs-c-top-fg',
  '--xs-c-top-hover',
  '--xs-r-btn',
  '--xs-r-input',
  '--xs-r-search',
  '--xs-r-card',
  '--xs-r-row',
  '--xs-btn-weight',
  '--xs-shadow-pop',
  '--xs-dur-fast',
  '--xs-ease-standard',
  // The rest of what the library stylesheets the kit loads (app/(sandbox)/plugin-kit.css) read:
  // components/ui/styles/{actions,inputs,data}.css and components/settings/settings.css.
  '--xs-btn-px',
  '--xs-c-avatar-bg',
  '--xs-c-avatar-fg',
  '--xs-c-bg',
  '--xs-c-ctrl-soft',
  '--xs-c-focus-top',
  '--xs-c-ok-bg',
  '--xs-c-ok-fg',
  '--xs-c-on',
  '--xs-c-on-on',
  '--xs-c-rail-focus',
  '--xs-c-rail-hover',
  '--xs-c-row-line',
  '--xs-c-sel',
  '--xs-c-skel',
  '--xs-c-skel-hi',
  '--xs-c-surface2',
  '--xs-c-unread',
  '--xs-c-warn-bg',
  '--xs-c-warn-fg',
  // The file-type icon colours (.xs-ftype-*): the app accents image, video and audio use, and the brand's
  // own text and slides colours when it sets them.
  '--xs-c-app-indigo',
  '--xs-c-app-red',
  '--xs-c-app-saffron',
  '--xs-brand-ftype-text',
  '--xs-brand-ftype-slides',
  '--xs-cell-py',
  '--xs-dur-base',
  '--xs-dur-slow',
  '--xs-ease-enter',
  '--xs-ease-exit',
  '--xs-font-display',
  '--xs-font-ui',
  '--xs-fs',
  '--xs-h-weight',
  '--xs-lift',
  '--xs-list-inset',
  '--xs-loop-caret',
  '--xs-loop-spin',
  '--xs-loop-sweep',
  '--xs-mark',
  '--xs-pad',
  '--xs-pad-lg',
  '--xs-press-row',
  '--xs-press-scale',
  '--xs-progress',
  '--xs-r-badge',
  '--xs-r-check',
  '--xs-r-control',
  '--xs-rail-bar-on',
  '--xs-row-py',
  '--xs-stroke',
  '--xs-th-case',
  '--xs-th-fs',
  '--xs-th-track',
  '--xs-tree-level',
  '--xs-ui-badge-dot',
  '--xs-ui-btn-h',
  '--xs-ui-btn-h-lg',
  '--xs-ui-btn-h-sm',
  '--xs-ui-ghost-deco',
  '--xs-ui-input-bw',
  '--xs-ui-input-focus',
  '--xs-ui-input-h',
  '--xs-ui-input-inset',
  '--xs-ui-knob-r',
  '--xs-ui-list-hd-case',
  '--xs-ui-list-hd-fs',
  '--xs-ui-list-hd-pt',
  '--xs-ui-list-hd-track',
  '--xs-ui-mark-r',
  '--xs-ui-row-gap',
  '--xs-ui-row-sep',
  '--xs-ui-sel-mark',
  '--xs-ui-switch-r',
  '--xs-ui-th-fg',
];

// Mirrors the body font stack in app/globals.css. Used when no document is
// available (SSR) or the body has no resolvable font-family yet.
const FALLBACK_FONT_FAMILY =
  '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Helvetica Neue", Arial, "Noto Sans Thai", "Leelawadee UI", Tahoma, sans-serif';

/**
 * Read the host's resolved theme off `<html>`. Reading computed styles means
 * the snapshot automatically reflects the active built-in *and* custom theme,
 * not just the static globals.css defaults.
 */
export function snapshotHostTheme(): ThemeSnapshot {
  if (typeof document === 'undefined' || typeof getComputedStyle === 'undefined') {
    return { dark: false, fontFamily: FALLBACK_FONT_FAMILY, vars: {} };
  }
  const root = document.documentElement;
  const computed = getComputedStyle(root);
  const vars: Record<string, string> = {};
  for (const token of THEME_TOKENS) {
    const value = computed.getPropertyValue(token).trim();
    if (value) vars[token] = value;
  }
  const bodyFont = document.body ? getComputedStyle(document.body).fontFamily : '';
  return {
    dark: root.classList.contains('dark'),
    fontFamily: bodyFont || FALLBACK_FONT_FAMILY,
    vars,
  };
}

/**
 * Build the CSS the sandbox injects to replay a snapshot. Pure (no DOM access)
 * so it can run inside the iframe runtime. The `:root` block restores the
 * host's token values; the `html, body` block gives plugin slots the app font
 * and a theme-aware default text colour with a transparent background (the
 * host's themed container shows through).
 */
export function themeSnapshotToCSS(snapshot: ThemeSnapshot): string {
  const declarations = Object.entries(snapshot.vars)
    .map(([name, value]) => `  ${name}: ${value};`)
    .join('\n');
  const colorScheme = snapshot.dark ? 'dark' : 'light';
  return [
    ':root {',
    declarations,
    `  color-scheme: ${colorScheme};`,
    // The user's font size setting, so rem units in a slot match the app.
    ...(snapshot.vars['--font-size-base'] ? ['  font-size: var(--font-size-base);'] : []),
    '}',
    'html, body {',
    `  font-family: ${snapshot.fontFamily};`,
    '  color: var(--color-foreground, inherit);',
    '  background: transparent;',
    '}',
  ].join('\n');
}
