// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (c) ibis inc.
// Additional terms under AGPL-3.0 section 7(b): see NOTICE.
//! The colours of the app's chrome (title row, menus, toolbars, panels, dialogs) in the light and the dark appearance
//! (todo-fix #78). One place decides them.
//!
//! The chrome's code names its colours as upstream's light-mode values (`rgb(0xf8fafd)`); in the files of the chrome the
//! `rgb` of this module stands in for gpui's. XploreSuite: every such value is resolved onto the chosen theme's tokens
//! (`xploresuite::colors`, generated from brand/brand.json: the same `--xs-c-*` the web app uses), in the light and the dark
//! appearance alike (`chrome`): the known surfaces, lines, texts and the upstream blue accents by their role, the other neutral
//! greys by their lightness on the theme's surface -> border -> muted -> text ramp, the status hues on the theme's ok / warn /
//! bad. Only a colour with a hue of its own that has no role keeps the old rule (itself in light, its lightness turned over in
//! dark).
//! What is in the document (the pages, the cells, the slides) is drawn with gpui's own `rgb` (or `doc`) and stays as it is,
//! as Microsoft Office's does.
//!
//! The appearance follows the system's (`follow`, from the window's appearance, in the browser the
//! `prefers-color-scheme`), at once when it changes; the theme follows `<html data-xs-theme>` on the same event.

use std::sync::atomic::{AtomicBool, Ordering};

use gpui_kit::component::theme::{Theme, ThemeMode};
use gpui_kit::*;

static DARK: AtomicBool = AtomicBool::new(false);
/// The appearance set by hand over the system's (the scenarios): `0` none, `1` light, `2` dark.
static FORCED: std::sync::atomic::AtomicU8 = std::sync::atomic::AtomicU8::new(0);

/// Whether the chrome is drawn in the dark appearance now.
pub fn is_dark() -> bool {
    DARK.load(Ordering::Relaxed)
}

/// `hex` (`0xRRGGBB`, upstream's colour in the light appearance) as the chrome shows it now: on the chosen theme (`chrome`).
pub fn rgb(hex: u32) -> Rgba {
    gpui::rgb(chrome(hex))
}

/// `hex` resolved on the chosen theme and appearance now.
pub fn chrome(hex: u32) -> u32 {
    let t = crate::xploresuite::current();
    resolve(hex, if is_dark() { &t.dark } else { &t.light }, &t.light, is_dark())
}

/// The roles of upstream's chrome colours (exact values; the light appearance's). Anything not here is placed by `resolve`'s rules.
#[derive(Clone, Copy, PartialEq, Eq, Debug)]
pub(crate) enum Role {
    /// The bars, panels, menus and dialogs.
    Surface,
    /// The desk around the pages, the slides and the cells.
    Desk,
    /// A raised or alternate surface (a panel's header, an even row).
    Surface2,
    Border,
    Text,
    /// Secondary text and icons.
    Muted,
    /// A selected row or chip.
    Selected,
    Hover,
    /// The upstream blue accents (links, focus, the primary button, a chosen tab's line).
    Primary,
    Ok,
    Warn,
    Bad,
    /// A pale tint of a status hue (a note's background): the status colour at 12 % over the surface.
    OkTint,
    WarnTint,
    BadTint,
}

/// Upstream's colours whose role is known (chrome.rs's constants and the values the chrome repeats most).
pub(crate) const ROLES: &[(u32, Role)] = &[
    (0xffffff, Role::Surface),
    (crate::chrome::APP_BG, Role::Surface),
    (crate::chrome::TOOLBAR_BG, Role::Surface),
    (0xf8f9fa, Role::Surface2),
    (0xf1f3f4, Role::Hover),
    (0xf0f4f9, Role::Desk),
    (crate::chrome::BORDER, Role::Border),
    (0xc7c7c7, Role::Border),
    (0xe0e0e0, Role::Border),
    (0xe8eaed, Role::Border),
    (crate::chrome::TEXT, Role::Text),
    (0x202124, Role::Text),
    (0x3c4043, Role::Text),
    (0x000000, Role::Text),
    (crate::chrome::ICON, Role::Muted),
    (crate::chrome::TEXT_SECONDARY, Role::Muted),
    (0x80868b, Role::Muted),
    (crate::chrome::SELECTED_ROW_BG, Role::Selected),
    (0xd3e3fd, Role::Selected),
    (0xe3f2fd, Role::Selected),
    (0xc2e7ff, Role::Selected),
    (0x1a73e8, Role::Primary),
    (0x0b57d0, Role::Primary),
    (0x1967d2, Role::Primary),
    (0x4a90e2, Role::Primary),
    (0x0078d4, Role::Primary),
    (0x8ab4f8, Role::Primary),
    (crate::chrome::PRIMARY_BUTTON_BG, Role::Primary),
    (0xd93025, Role::Bad),
    (0xb3261e, Role::Bad),
    (0xc5312b, Role::Bad),
    (0xd32f2f, Role::Bad),
    (0xc62828, Role::Bad),
    (0xd9534f, Role::Bad),
    (0x137333, Role::Ok),
    (0x2e7d32, Role::Ok),
    (0x188038, Role::Ok),
    (0x1e8e3e, Role::Ok),
    (0xf57f17, Role::Warn),
    (0xe37400, Role::Warn),
    (0xb06000, Role::Warn),
    (0xe8f5e9, Role::OkTint),
    (0xe6f4ea, Role::OkTint),
    (0xffebee, Role::BadTint),
    (0xfce8e6, Role::BadTint),
    (0xfbe9e7, Role::BadTint),
    (0xfff8e1, Role::WarnTint),
    (0xfff4e5, Role::WarnTint),
    (0xfef7e0, Role::WarnTint),
    (0xfbf0d9, Role::WarnTint),
    (0xfff4ce, Role::WarnTint),
];

/// The colour of `role` in the theme colours `k`.
pub(crate) fn role_color(role: Role, k: &crate::xploresuite::ThemeColors) -> u32 {
    match role {
        Role::Surface => k.surface,
        Role::Desk => k.bg,
        Role::Surface2 => k.surface2,
        Role::Border => k.border,
        Role::Text => k.text,
        Role::Muted => k.muted,
        Role::Selected => k.sel,
        Role::Hover => k.hover,
        Role::Primary => k.primary,
        Role::Ok => k.ok,
        Role::Warn => k.warn,
        Role::Bad => k.bad,
        Role::OkTint => mix(k.ok, k.surface, 0.12),
        Role::WarnTint => mix(k.warn, k.surface, 0.12),
        Role::BadTint => mix(k.bad, k.surface, 0.12),
    }
}

/// `top` laid over `base` at `alpha` (0..=1), per channel.
pub(crate) fn mix(top: u32, base: u32, alpha: f32) -> u32 {
    let ch = |shift: u32| {
        let (t, b) = (((top >> shift) & 255) as f32, ((base >> shift) & 255) as f32);
        ((t * alpha + b * (1.0 - alpha)).round().clamp(0.0, 255.0) as u32) << shift
    };
    ch(16) | ch(8) | ch(0)
}

/// Lightness (HSL, 0..=1) and chroma (max - min, 0..=1) of `hex`.
fn lightness_chroma(hex: u32) -> (f32, f32) {
    let (r, g, b) = (((hex >> 16) & 255) as f32 / 255.0, ((hex >> 8) & 255) as f32 / 255.0, (hex & 255) as f32 / 255.0);
    let (max, min) = (r.max(g).max(b), r.min(g).min(b));
    ((max + min) / 2.0, max - min)
}

/// A neutral grey of upstream's light chrome (lightness `l`) on the theme's ramp: white the surface, the light greys of the panels
/// the alternate surface, the line greys the border, the secondary-text grey the muted text, the dark greys the text.
fn ramp(l: f32, k: &crate::xploresuite::ThemeColors) -> u32 {
    let stops: [(f32, u32); 6] = [(1.0, k.surface), (0.955, k.surface2), (0.86, k.border), (0.38, k.muted), (0.12, k.text), (0.0, k.text)];
    for w in stops.windows(2) {
        let ((hi, a), (lo, b)) = (w[0], w[1]);
        if l >= lo {
            let t = if hi > lo { (l - lo) / (hi - lo) } else { 1.0 };
            return mix(a, b, t.clamp(0.0, 1.0));
        }
    }
    k.text
}

/// Upstream's light chrome colour `hex` on the theme colours `k` (the appearance shown; `light` the theme's light colours, whose
/// values the chrome sometimes passes back in, e.g. the sheet's selection colour), `dark` whether `k` is the dark appearance.
pub(crate) fn resolve(hex: u32, k: &crate::xploresuite::ThemeColors, light: &crate::xploresuite::ThemeColors, dark: bool) -> u32 {
    let hex = hex & 0xff_ffff;
    if let Some((_, role)) = ROLES.iter().find(|(h, _)| *h == hex) {
        return role_color(*role, k);
    }
    // A value of the theme's own light colours (passed through the chrome's `rgb`): the same role now.
    for (value, role) in [(light.primary, Role::Primary), (light.sel, Role::Selected), (light.hover, Role::Hover), (light.border, Role::Border), (light.text, Role::Text), (light.muted, Role::Muted), (light.bg, Role::Desk), (light.surface2, Role::Surface2)] {
        if value == hex {
            return role_color(role, k);
        }
    }
    if light.link == hex {
        return k.link;
    }
    let (l, chroma) = lightness_chroma(hex);
    // A neutral grey (or a nearly grey tint, as Google's blue-greys 0xf8fafd, 0x5f6368).
    if chroma <= 0.08 {
        return ramp(l, k);
    }
    if dark { darker(hex) } else { hex }
}

/// A colour of the document (the page, a caret on it, ...): gpui's own `rgb`, the same in both appearances.
pub fn doc(hex: u32) -> Rgba {
    gpui::rgb(hex)
}

/// `rgb` with an alpha (`0..=1`).
#[allow(dead_code)]
pub(crate) fn rgba_of(hex: u32, alpha: f32) -> Hsla {
    let mut c: Hsla = rgb(hex).into();
    c.a = alpha;
    c
}

/// A translucent overlay (a hover or a pressed shade, a thin divider): the theme's text colour, `alpha` thick (upstream: grey of
/// lightness `light` over light, white over dark; the theme's text is near black in light, near white in dark, tinted as the theme).
pub fn shade(light: f32, alpha: f32) -> Hsla {
    let _ = light;
    let mut c: Hsla = gpui::rgb(crate::xploresuite::colors().text).into();
    c.a = alpha;
    c
}

/// `top` (with its alpha) laid over the opaque `base`: the colour that shows, as the alpha compositing of a translucent cover.
pub(crate) fn over(base: Hsla, top: Hsla) -> Hsla {
    let (b, t) = (Rgba::from(base), Rgba::from(top));
    let mix = |below: f32, above: f32| above * t.a + below * (1. - t.a);
    Rgba { r: mix(b.r, t.r), g: mix(b.g, t.g), b: mix(b.b, t.b), a: b.a }.into()
}

/// `white()` of the chrome: the colour of its surfaces (the title row, the panels, the menus).
pub fn white() -> Hsla {
    rgb(0xffffff).into()
}

/// The blue of a selection (a selected dropdown or list row, the selected text of a field) in the dark appearance.
/// The lightness-turned counterpart of the light pale blue (`SELECTED_ROW_BG`, 0xe8f0fe) is 0x142137, 1.06:1 against the
/// dark surface 0x1c1c1c, so a selected row could hardly be told from the others. This is the same hue (217 degrees) at
/// HSL lightness 38% and saturation 53%: 2.3:1 against 0x1c1c1c, and the chrome's text (0xe3e3e3) reads on it at 5.7:1.
pub(crate) const DARK_SELECTION_BG: u32 = 0x2f5597;

/// Light colours whose dark counterpart is fixed by hand instead of by turning the lightness over.
const DARK_FIXED: &[(u32, u32)] = &[(0xe8f0fe, DARK_SELECTION_BG)];

/// The dark counterpart of the light colour `hex`: lightness turned over, kept off pure black and white, hue and saturation kept.
pub(crate) fn darker(hex: u32) -> u32 {
    if let Some((_, dark)) = DARK_FIXED.iter().find(|(light, _)| *light == hex) { return *dark; }
    let (r, g, b) = (((hex >> 16) & 255) as f32 / 255.0, ((hex >> 8) & 255) as f32 / 255.0, (hex & 255) as f32 / 255.0);
    let (max, min) = (r.max(g).max(b), r.min(g).min(b));
    let l = (max + min) / 2.0;
    let d = max - min;
    let s = if d == 0.0 { 0.0 } else { d / (1.0 - (2.0 * l - 1.0).abs()) };
    let h = if d == 0.0 {
        0.0
    } else if max == r {
        (((g - b) / d) % 6.0 + 6.0) % 6.0
    } else if max == g {
        (b - r) / d + 2.0
    } else {
        (r - g) / d + 4.0
    };
    // White to a dark grey (0.11), black to a light one (0.89); the middle stays.
    let l2 = 0.11 + (1.0 - l) * 0.78;
    // A tinted light surface (a pale blue) keeps its hue but not its strength.
    let s2 = if l > 0.8 { s * 0.5 } else { s };
    let c = (1.0 - (2.0 * l2 - 1.0).abs()) * s2;
    let x = c * (1.0 - ((h % 2.0) - 1.0).abs());
    let m = l2 - c / 2.0;
    let (r2, g2, b2) = match h as u32 {
        0 => (c, x, 0.0),
        1 => (x, c, 0.0),
        2 => (0.0, c, x),
        3 => (0.0, x, c),
        4 => (x, 0.0, c),
        _ => (c, 0.0, x),
    };
    let byte = |v: f32| (((v + m) * 255.0).round().clamp(0.0, 255.0)) as u32;
    byte(r2) << 16 | byte(g2) << 8 | byte(b2)
}

/// Runs `f` and leaves the chrome's appearance as it was: a headless app started inside `f` follows its own (light) window
/// appearance, and the appearance is one for the whole process (the chrome of a window that is dark would turn light).
pub fn keep_appearance<T>(f: impl FnOnce() -> T) -> T {
    let dark = DARK.load(Ordering::Relaxed);
    let out = f();
    DARK.store(dark, Ordering::Relaxed);
    out
}

/// The theme of the components (buttons, inputs, menus) and the colours the chrome sets over it, for the appearance now.
pub fn apply_theme(window: Option<&mut Window>, cx: &mut App) {
    Theme::change(if is_dark() { ThemeMode::Dark } else { ThemeMode::Light }, window, cx);
    crate::settings_dialog::apply_scrollbar_mode_only(cx);
    let theme = Theme::global_mut(cx);
    crate::chrome::apply_primary_button_colors(theme);
    // XploreSuite: every surface, line, text and accent of the components from the chosen theme's tokens (the desk `muted`, the
    // sidebar, the title and status bars, tabs, lists, tables, popovers ...), then the Base layer's copy follows.
    crate::xploresuite::apply_theme(theme, is_dark());
    Theme::sync_base(cx);
    // The chrome's font is the theme's UI font (fetched once, the bundled one until it comes).
    crate::ui_fonts::ensure(cx);
}

/// The system's appearance is what the chrome shows now (the window's, or the application's with no window).
pub fn follow(appearance: WindowAppearance, window: Option<&mut Window>, cx: &mut App) {
    let dark = match FORCED.load(Ordering::Relaxed) {
        1 => false,
        2 => true,
        _ => matches!(appearance, WindowAppearance::Dark | WindowAppearance::VibrantDark),
    };
    if DARK.swap(dark, Ordering::Relaxed) == dark && cx.has_global::<Theme>() && Theme::global(cx).mode.is_dark() == dark && !crate::xploresuite::theme_changed() { // XploreSuite: also on a theme switch
        return;
    }
    apply_theme(window, cx);
    cx.refresh_windows();
}

/// A window's changes of appearance are followed from now on (the application's was set at start).
pub(crate) fn watch(window: &mut Window, _cx: &mut App) {
    window.observe_window_appearance(|window, cx| follow(window.appearance(), None, cx)).detach();
}

/// The host's `theme` (`light` or `dark`; `None`: the system's, `auto`) is the appearance, over the system's. Set before the editor
/// starts (`host::install`); the chrome follows it from the first frame.
pub(crate) fn set_host_theme(dark: Option<bool>) {
    FORCED.store(match dark { None => 0, Some(false) => 1, Some(true) => 2 }, Ordering::Relaxed);
}

/// The appearance set by hand (the scenarios).
#[cfg(feature = "scenarios")]
pub fn force(dark: bool, cx: &mut App) {
    FORCED.store(if dark { 2 } else { 1 }, Ordering::Relaxed);
    follow(if dark { WindowAppearance::Dark } else { WindowAppearance::Light }, None, cx);
}

/// The system is dark, as on a real machine whose window appearance is dark: the chrome is dark, with nothing forced (so a later
/// `follow` of another window's appearance can still change it).
#[cfg(feature = "scenarios")]
pub fn system_dark(cx: &mut App) {
    FORCED.store(0, Ordering::Relaxed);
    DARK.store(true, Ordering::Relaxed);
    apply_theme(None, cx);
    cx.refresh_windows();
}

/// The system's appearance is followed again (after `force`).
#[cfg(feature = "scenarios")]
pub fn release(cx: &mut App) {
    FORCED.store(0, Ordering::Relaxed);
    follow(cx.window_appearance(), None, cx);
}

#[cfg(test)]
mod tests {
    use super::{darker, DARK_SELECTION_BG};

    #[test]
    fn dark_counterparts() {
        assert_eq!(darker(0xffffff), 0x1c1c1c);
        assert_eq!(darker(0x000000), 0xe3e3e3);
        // Mid grey stays about where it is; a hue is kept.
        let mid = darker(0x808080);
        assert!((mid >> 16 & 255) as i32 - 0x80 < 8);
        let blue = darker(0x1a73e8);
        assert!((blue & 255) > (blue >> 16 & 255));
    }

    fn luminance(hex: u32) -> f32 {
        let f = |v: u32| {
            let c = (v & 255) as f32 / 255.0;
            if c <= 0.03928 { c / 12.92 } else { ((c + 0.055) / 1.055).powf(2.4) }
        };
        0.2126 * f(hex >> 16) + 0.7152 * f(hex >> 8) + 0.0722 * f(hex)
    }
    fn contrast(a: u32, b: u32) -> f32 {
        let (x, y) = (luminance(a), luminance(b));
        (x.max(y) + 0.05) / (x.min(y) + 0.05)
    }

    /// The chrome's text (the font names of the font list are drawn in it) reads on the chrome's surfaces in the dark appearance (#114:
    /// the font previews were baked in #1f1f1f, 1.2:1 on the dark list).
    #[core::prelude::v1::test]
    fn dark_text_reads_on_dark_surfaces() {
        let text = crate::chrome::TEXT;
        for surface in [0xffffff, crate::chrome::APP_BG] {
            assert!(contrast(darker(text), darker(surface)) >= 7.0, "{surface:06x}");
            assert!(contrast(text, surface) >= 7.0, "light {surface:06x}");
        }
        assert!(contrast(0x1f1f1f, darker(0xffffff)) < 3.0, "the old baked colour is what was unreadable");
    }

    /// The selection blue of the dark appearance reads: the text on it, and the blue against the dark surface (the pale blue
    /// of the light appearance is untouched).
    #[core::prelude::v1::test]
    fn dark_selection_blue_reads() {
        let surface = darker(0xffffff);
        assert_eq!(darker(crate::chrome::SELECTED_ROW_BG), DARK_SELECTION_BG);
        assert!(contrast(darker(crate::chrome::TEXT), DARK_SELECTION_BG) >= 4.5);
        assert!(contrast(DARK_SELECTION_BG, surface) >= 2.0);
    }

    /// A half-transparent cover over a colour is the average of the two; an opaque cover hides it and a clear one leaves it.
    #[core::prelude::v1::test]
    fn over_is_the_alpha_compositing() {
        use super::{over, Rgba};
        let (base, grey) = (Rgba { r: 1., g: 0.5, b: 0., a: 1. }, Rgba { r: 0.5, g: 0.5, b: 0.5, a: 0.5 });
        let half = Rgba::from(over(base.into(), grey.into()));
        assert!((half.r - 0.75).abs() < 1e-4 && (half.g - 0.5).abs() < 1e-4 && (half.b - 0.25).abs() < 1e-4 && half.a == 1.);
        let hidden = Rgba::from(over(base.into(), Rgba { a: 1., ..grey }.into()));
        assert!((hidden.r - 0.5).abs() < 1e-4);
        let same = Rgba::from(over(base.into(), Rgba { a: 0., ..grey }.into()));
        assert!((same.r - 1.).abs() < 1e-4);
    }

    /// XploreSuite: the chrome's known colours land on the chosen theme's tokens in every theme and appearance (the layer table
    /// of build/office-perf/CONTRACT.md): bars and panels `surface`, the desk `bg`, lines `border`, text `text`, icons and secondary
    /// text `muted`, a selected row `sel`, the upstream blues `primary`.
    #[core::prelude::v1::test]
    fn chrome_colours_are_the_theme_tokens() {
        use super::resolve;
        use crate::chrome::{APP_BG, BORDER, ICON, SELECTED_ROW_BG, TEXT, TEXT_SECONDARY, TOOLBAR_BG};
        for t in crate::xploresuite::THEMES.iter() {
            for (k, dark) in [(&t.light, false), (&t.dark, true)] {
                let r = |hex| resolve(hex, k, &t.light, dark);
                let name = format!("{} dark={dark}", t.id);
                assert_eq!(r(0xffffff), k.surface, "{name}: white");
                assert_eq!(r(APP_BG), k.surface, "{name}: menu bar");
                assert_eq!(r(TOOLBAR_BG), k.surface, "{name}: toolbar");
                assert_eq!(r(BORDER), k.border, "{name}: border");
                assert_eq!(r(TEXT), k.text, "{name}: text");
                assert_eq!(r(ICON), k.muted, "{name}: icons");
                assert_eq!(r(TEXT_SECONDARY), k.muted, "{name}: secondary text");
                assert_eq!(r(SELECTED_ROW_BG), k.sel, "{name}: selected row");
                assert_eq!(r(0x1a73e8), k.primary, "{name}: accent");
                assert_eq!(r(0xd93025), k.bad, "{name}: error red");
                assert_eq!(r(t.light.primary), k.primary, "{name}: the theme's own primary passed back in");
                // The text reads on the bars.
                assert!(contrast(r(TEXT), r(APP_BG)) >= 4.5, "{name}: text on the bar");
                assert!(contrast(r(TEXT_SECONDARY), r(0xffffff)) >= 3.0, "{name}: secondary text on the surface");
            }
        }
    }

    /// The neutral greys keep their order on the theme's ramp (a lighter grey stays nearer the surface) in light and dark, and a
    /// colour with a hue of its own and no role keeps the old rule.
    #[core::prelude::v1::test]
    fn neutral_greys_follow_the_ramp() {
        use super::resolve;
        for t in crate::xploresuite::THEMES.iter() {
            for (k, dark) in [(&t.light, false), (&t.dark, true)] {
                let greys = [0xfafafa_u32, 0xeeeeee, 0xdddddd, 0xbbbbbb, 0x999999, 0x777777, 0x555555, 0x333333, 0x111111];
                let d = |hex: u32| contrast(resolve(hex, k, &t.light, dark), k.surface);
                for w in greys.windows(2) {
                    assert!(d(w[1]) + 1e-3 >= d(w[0]), "{} dark={dark}: {:06x} then {:06x}", t.id, w[0], w[1]);
                }
                let purple = 0x9c27b0;
                assert_eq!(resolve(purple, k, &t.light, dark), if dark { darker(purple) } else { purple });
            }
        }
    }
}
