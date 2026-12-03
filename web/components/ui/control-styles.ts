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

/** Floating panels (popover, menu, select list, tooltip-like cards). data-slot names match app/xploresuite.css. */
export const POPOVER_SURFACE =
  "rounded-(--xs-r-card) border border-(--xs-c-border) bg-(--xs-c-surface) text-(--xs-c-text) shadow-(--xs-shadow-pop)";

/** Opening and closing of floating panels: tw-animate-css, timed by the motion tokens (app/xploresuite.css). */
export const POPOVER_MOTION =
  "data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0 " +
  "data-[state=closed]:zoom-out-95 data-[state=open]:zoom-in-95 motion-reduce:data-[state=open]:zoom-in-100 motion-reduce:data-[state=closed]:zoom-out-100";

/** One row of a menu or list (dropdown item, select item, command item). */
export const MENU_ITEM =
  "relative flex w-full cursor-default select-none items-center gap-2 rounded-(--xs-r-row) px-2 py-1.5 text-sm outline-none " +
  "text-(--xs-c-text) data-[highlighted]:bg-(--xs-c-hover) data-[selected=true]:bg-(--xs-c-hover) " +
  "data-[disabled]:pointer-events-none data-[disabled]:opacity-50 data-[disabled=true]:pointer-events-none data-[disabled=true]:opacity-50 " +
  "[&_svg]:size-4 [&_svg]:shrink-0";
