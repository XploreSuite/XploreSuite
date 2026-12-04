// SPDX-License-Identifier: AGPL-3.0-only
//
// XploreSuite: the class strings the library's controls share. Every value is a theme token
// (--xs-*, contract in ./theme/themes.generated.ts) or a Tailwind colour mapped onto one
// (app/xploresuite.css), so a theme switch restyles every control without a reload. The
// theme's structural flags arrive through the tokens too: --xs-r-btn is a pill in Friendly
// Rounded and square in Crisp Grid, --xs-shadow-pop is none where data-xs-shadows="off".

/** The keyboard focus ring: drawn only for keyboard focus, in the theme's focus colour. */
export const FOCUS_RING =
  "outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-(--xs-c-focus)";

/** Hover and colour changes: the theme's fast duration and standard easing (reduced motion shortens them). */
export const CONTROL_TRANSITION =
  "transition-[color,background-color,border-color,box-shadow,opacity] duration-(--xs-dur-fast) ease-(--xs-ease-standard)";

/** A field: input background, control border, focus in the focus colour, invalid in the error colour. */
export const FIELD_SURFACE =
  "rounded-(--xs-r-input) border border-(--xs-c-ctrl) bg-(--xs-c-input-bg) text-(--xs-c-text) " +
  "hover:border-(--xs-c-muted) " +
  "focus-visible:outline-none focus-visible:border-(--xs-c-focus) focus-visible:ring-2 focus-visible:ring-(--xs-c-focus-halo) " +
  "aria-invalid:border-(--xs-c-bad-fg) data-[state=open]:border-(--xs-c-focus) " +
  "disabled:cursor-not-allowed disabled:opacity-50 " +
  CONTROL_TRANSITION;

/** Floating panels (popover, menu, select list, tooltip-like cards): the library's popover surface
 * (styles/overlays.css .xs-popover: surface, soft control border, card radius, pop shadow, and the
 * menu motion on Radix data-state open / closed). Kept for screens that draw their own panel. */
export const POPOVER_SURFACE = "xs-popover";

/** Opening and closing of floating panels: part of .xs-popover / .xs-menu now (data-state drives it). */
export const POPOVER_MOTION = "";

/** One row of a menu or list (dropdown item, select item, command item): styles/overlays.css .xs-menu-item. */
export const MENU_ITEM = "xs-menu-item";
