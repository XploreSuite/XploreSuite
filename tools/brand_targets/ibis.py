# SPDX-License-Identifier: AGPL-3.0-only
"""Brand target: ibisOffice web editor (office) -> XploreSuite Docs / Sheets / Slides.

Generated from brand/brand.json and the mark it references (never edit by hand):
  office/www/xploresuite/                  shared shell bundle (bar, switcher, fonts, icons)
  office/www/xploresuite/xs-office-glue.js        page glue: section label from the open document's type,
                                                       first-run font prompt off by default
  office/www/xploresuite/manifest.webmanifest
  office/crates/ibis-office-shell/src/xploresuite.rs
                                                       Rust constants from brand/brand.json (names, source and help
                                                       URLs, the themes' colours / fonts / corners / motion, mark
                                                       SVG) + the start-screen / About brand blocks
  office/crates/ibis-doc-model/src/xploresuite_brand.rs
                                                       APP_NAME for saved-file metadata and the UI tables' {app}
Hand patches that call into the generated module (one line each; see UPSTREAM.md "Our patches"):
  crates/ibis-office-shell/src/lib.rs          `pub mod xploresuite;`
  crates/ibis-office-shell/src/palette.rs      apply_theme -> xploresuite::apply_theme
  crates/ibis-office-shell/src/start_view.rs   brand block instead of the ibisOffice logo; product caption under each new tile
  crates/ibis-office-shell/src/about.rs        XploreSuite brand above, AGPL source link below (Powered by ibisOffice kept)
  crates/ibis-office-shell/src/host.rs         Help > Source Code (AGPL) falls back to xploresuite::SOURCE_URL
  www/main.ts                                  'Starting XploreSuite…' while the wasm starts
  www/index.html                               shell include, favicon/manifest, canvas below the bar
"""
import json
import re

I = "office"
WWW = f"{I}/www"


def hexu32(h):
    h = h.lstrip("#")
    if len(h) == 3:
        h = "".join(c * 2 for c in h)
    return "0x" + h.lower()


def rust_str(s):
    return json.dumps(s, ensure_ascii=False)  # a JSON string is a valid Rust string literal for this content


def mark_svg(ctx, key="mark"):
    svg = ctx.mark_svg(key)  # tokens.logo.mark, comments and own width/height stripped
    # GPUI rasterises an SVG at its own width/height: give it explicit ones the code fills in per use.
    svg = re.sub(r"<svg\b", '<svg width="{w}" height="{w}"', svg, count=1)
    return svg


COLOR_FIELDS = (("primary", "primary"), ("primary_hover", "primaryHover"), ("on_primary", "onPrimary"), ("link", "link"),
                ("focus", "focus"), ("text", "text"), ("muted", "muted"), ("bg", "bg"), ("surface", "surface"),
                ("surface2", "surface2"), ("border", "border"), ("input_bg", "inputBg"), ("sel", "sel"), ("hover", "hover"),
                ("ok", "okFg"), ("warn", "warnFg"), ("bad", "badFg"), ("top_bg", "topBg"), ("top_fg", "topFg"))


def _px(v):
    v = str(v).strip()
    if not v.endswith("px"):
        raise SystemExit(f"ibis brand: radius {v!r} is not in px")
    return float(v[:-2])


def rust_themes(ctx):
    """ThemeColors / ThemeTokens for every theme x mode of brand.json (no hand-written values)."""
    th = ctx.th
    fields = "\n".join(f"    pub {f}: u32," for f, _k in COLOR_FIELDS)
    out = [f"""/// The colours of one theme in one appearance (from themes[].colors in brand.json; 0xRRGGBB).
#[derive(Clone, Copy, Debug)]
pub struct ThemeColors {{
{fields}
}}

/// One selectable theme (brand.json themes[]): colours per appearance, font family names, corners,
/// shadows and motion. `id` is the value of `<html data-xs-theme>` on the web.
#[derive(Clone, Copy, Debug)]
pub struct ThemeTokens {{
    pub id: &'static str,
    pub name: &'static str,
    pub ui_font: &'static str,
    /// The typeface id of `ui_font` (brand.json typefaces.*): its TTFs are office/asset/ui-fonts/<id>/ (tools/office-ui-fonts.py).
    pub ui_font_id: &'static str,
    pub display_font: &'static str,
    pub light: ThemeColors,
    pub dark: ThemeColors,
    /// Controls (radii.input) and large elements (radii.dialog, at most 24px), in px.
    pub radius: f32,
    pub radius_lg: f32,
    pub shadows: bool,
    pub dur_fast: u64,
    pub dur_base: u64,
    pub dur_slow: u64,
    /// cubic-bezier control points.
    pub ease_standard: [f32; 4],
    pub ease_enter: [f32; 4],
    pub ease_exit: [f32; 4],
}}
"""]

    def colors(t, mode):
        c = th.colors(t, mode)
        body = " ".join(f"{f}: {hexu32(c[k])}," for f, k in COLOR_FIELDS)
        return f"ThemeColors {{ {body} }}"

    def arr(a):
        return "[" + ", ".join(f"{float(x)!r}" for x in a) + "]"

    rows = []
    display = ctx.tokens["fonts"]["display"]["family"]
    for t in th.list:
        m = t["motion"]
        rows.append(f"""    ThemeTokens {{
        id: {rust_str(t['id'])},
        name: {rust_str(t['name'])},
        ui_font: {rust_str(th.ui_face(t)['family'])},
        ui_font_id: {rust_str(t['fonts']['ui'])},
        display_font: {rust_str(display)},
        light: {colors(t, 'light')},
        dark: {colors(t, 'dark')},
        radius: {_px(t['radii']['input'])!r},
        radius_lg: {min(_px(t['radii']['dialog']), 24.0)!r},
        shadows: {str(bool(t['layout']['shadows'])).lower()},
        dur_fast: {m['durations']['fast']},
        dur_base: {m['durations']['base']},
        dur_slow: {m['durations']['slow']},
        ease_standard: {arr(m['easing']['standard'])},
        ease_enter: {arr(m['easing']['enter'])},
        ease_exit: {arr(m['easing']['exit'])},
    }},""")
    out.append(f"/// Every theme of brand/brand.json, in its order.\npub const THEMES: [ThemeTokens; {len(rows)}] = [\n"
               + "\n".join(rows) + "\n];")
    out.append(f"/// brand.json defaultTheme ({th.default_id}).\npub const DEFAULT_THEME: usize = {th.ids.index(th.default_id)};")
    return "\n".join(out)


def rust_module(ctx):
    t = ctx.tokens
    p = t["products"]
    short = lambda full: full[len(t["name"]):].strip() if full.startswith(t["name"]) else full
    colors = [rust_themes(ctx)]
    svg = mark_svg(ctx).replace("{w}", "{W}")
    same_dark = t["logo"].get("markDark", t["logo"]["mark"]) == t["logo"]["mark"]
    dark_const = "MARK_SVG" if same_dark else rust_str(mark_svg(ctx, "markDark").replace("{w}", "{W}"))
    wm = t["wordmark"]
    w600 = {100: "THIN", 200: "EXTRA_LIGHT", 300: "LIGHT", 400: "NORMAL", 500: "MEDIUM", 600: "SEMIBOLD", 700: "BOLD", 800: "EXTRA_BOLD", 900: "BLACK"}
    return f'''// SPDX-License-Identifier: AGPL-3.0-only
// GENERATED by tools/apply-brand.py (tools/brand_targets/ibis.py) from brand/brand.json and its tokens.logo.mark.
// Do not edit: edit the tokens and run `python3 -I tools/apply-brand.py ibis`.
//! XploreSuite branding of the editor: the product's name, the AGPL source link, the theme colours and
//! the start-screen / About brand blocks. "Powered by ibisOffice" (NOTICE, docs/TRADEMARK.md) stays on the
//! About screen, from `about::POWERED_BY` / `about::PROJECT_URL`; nowhere else in the UI names ibisOffice.
#![allow(dead_code)]
use gpui_kit::component::{{h_flex, v_flex}};
use gpui_kit::*;

pub const NAME: &str = {rust_str(t["name"])};
/// The AGPL-3.0 source offer (tokens.sourceUrl).
pub const SOURCE_URL: &str = {rust_str(t["sourceUrl"])};
/// Help > Help (tokens.helpUrl, else tokens.sourceUrl).
pub const HELP_URL: &str = {rust_str(t.get("helpUrl") or t["sourceUrl"])};
pub const DOCS: &str = {rust_str(p["docs"])};
pub const SHEETS: &str = {rust_str(p["sheets"])};
pub const SLIDES: &str = {rust_str(p["slides"])};
/// "XploreSuite Docs · Sheets · Slides"
pub const PRODUCTS_LINE: &str = {rust_str(t["name"] + " " + " · ".join(short(p[k]) for k in ("docs", "sheets", "slides")))};
pub const SHORT_DOCS: &str = {rust_str(short(p["docs"]))};
pub const SHORT_SHEETS: &str = {rust_str(short(p["sheets"]))};
pub const SHORT_SLIDES: &str = {rust_str(short(p["slides"]))};
{chr(10).join(colors)}
/// tokens.logo.mark; `{{W}}` is the pixel size it is rasterised at.
const MARK_SVG: &str = {rust_str(svg)};
/// tokens.logo.markDark (on dark backgrounds).
const MARK_DARK_SVG: &str = {dark_const};
/// tokens.wordmark: live text in two weights ("Xplore" + "Suite"). Drawn in the editor's UI font: the display
/// font (woff2 for the web pages) is not loaded into GPUI's text system.
pub const WORDMARK: [&str; 2] = [{rust_str(wm["split"][0])}, {rust_str(wm["split"][1])}];
const WORDMARK_WEIGHTS: [FontWeight; 2] = [FontWeight::{w600[wm["weights"]["primary"]]}, FontWeight::{w600[wm["weights"]["secondary"]]}];

/// The chosen theme's UI font family (ThemeTokens.ui_font) when its font is in the text system (`loaded`: the text
/// system's family names), else `fallback`. GPUI's text system takes TrueType/OpenType only and the brand ships woff2,
/// so until a TTF/OTF of the family is loaded the editor keeps its bundled UI font.
pub fn ui_font_family<'a>(loaded: &[&str], fallback: &'a str) -> &'a str {{
    let ui = current().ui_font;
    if loaded.iter().any(|f| f.eq_ignore_ascii_case(ui)) {{ ui }} else {{ fallback }}
}}

/// The steps of the motion language (the chosen theme's durations).
#[derive(Clone, Copy, Debug)]
pub enum Motion {{
    Fast,
    Base,
    Slow,
}}

/// A duration of the chosen theme's motion. Under reduced motion every duration is the fast one (the
/// same rule as the web tokens: a short linear fade, no movement).
pub fn motion(kind: Motion) -> std::time::Duration {{
    let t = current();
    let ms = match kind {{
        _ if reduced_motion() => t.dur_fast,
        Motion::Fast => t.dur_fast,
        Motion::Base => t.dur_base,
        Motion::Slow => t.dur_slow,
    }};
    std::time::Duration::from_millis(ms.max(1))
}}

/// A CSS cubic-bezier(x1, y1, x2, y2) easing as GPUI's `fn(f32) -> f32` (`t` is the time fraction, the result the progress).
pub fn cubic_bezier(p: [f32; 4], t: f32) -> f32 {{
    let [x1, y1, x2, y2] = p;
    let t = t.clamp(0.0, 1.0);
    let bez = |a: f32, b: f32, s: f32| 3.0 * a * s * (1.0 - s) * (1.0 - s) + 3.0 * b * s * s * (1.0 - s) + s * s * s;
    // Solve x(s) = t by bisection (monotone in s for valid control points), then give y(s).
    let (mut lo, mut hi) = (0.0_f32, 1.0_f32);
    for _ in 0..24 {{
        let mid = (lo + hi) / 2.0;
        if bez(x1, x2, mid) < t {{ lo = mid }} else {{ hi = mid }}
    }}
    bez(y1, y2, (lo + hi) / 2.0)
}}
const LINEAR: [f32; 4] = [0.0, 0.0, 1.0, 1.0];
/// The chosen theme's easings (enter/exit are linear under reduced motion, as on the web).
pub fn ease_standard(t: f32) -> f32 {{
    cubic_bezier(current().ease_standard, t)
}}
pub fn ease_enter(t: f32) -> f32 {{
    cubic_bezier(if reduced_motion() {{ LINEAR }} else {{ current().ease_enter }}, t)
}}
pub fn ease_exit(t: f32) -> f32 {{
    cubic_bezier(if reduced_motion() {{ LINEAR }} else {{ current().ease_exit }}, t)
}}

/// The spreadsheet's selection colour (selected cell, sheet tab, range guides): the chosen theme's light-appearance
/// primary (the chrome's dark appearance maps it as every chrome colour); upstream used Excel's green 0x107c41.
pub fn selection_color() -> u32 {{
    current().light.primary
}}

fn dark() -> bool {{
    crate::palette::is_dark()
}}
/// The colours of the theme and appearance shown now (palette::chrome resolves the chrome's colours on them).
pub fn colors() -> &'static ThemeColors {{
    let t = current();
    if dark() {{ &t.dark }} else {{ &t.light }}
}}
fn color_of(hex: u32) -> Hsla {{
    gpui::rgb(hex).into()
}}
/// The accent for text and links now (light or dark appearance; never the fill-only primary).
pub fn primary() -> Hsla {{
    color_of(colors().link)
}}
fn ink() -> Hsla {{
    color_of(colors().text)
}}
fn muted() -> Hsla {{
    color_of(colors().muted)
}}

static APPLIED: std::sync::atomic::AtomicUsize = std::sync::atomic::AtomicUsize::new(usize::MAX);

/// The index in THEMES of the theme the page has chosen now: `<html data-xs-theme>`, set by the
/// shared shell / theme runtime from the user's choice (the default theme off the web).
pub fn chosen_index() -> usize {{
    #[cfg(target_family = "wasm")]
    {{
        use wasm_bindgen::JsValue;
        let get = |o: &JsValue, k: &str| js_sys::Reflect::get(o, &JsValue::from_str(k)).ok().filter(|v| !v.is_undefined() && !v.is_null());
        let id = get(&js_sys::global(), "document")
            .and_then(|d| get(&d, "documentElement"))
            .and_then(|e| get(&e, "dataset"))
            .and_then(|ds| get(&ds, "xsTheme"))
            .and_then(|v| v.as_string());
        if let Some(i) = id.and_then(|id| THEMES.iter().position(|t| t.id == id)) {{
            return i;
        }}
    }}
    DEFAULT_THEME
}}

/// The theme last applied (the chosen one before the first `apply_theme`).
pub fn current() -> &'static ThemeTokens {{
    let i = APPLIED.load(std::sync::atomic::Ordering::Relaxed);
    &THEMES[if i < THEMES.len() {{ i }} else {{ chosen_index() }}]
}}

/// Whether the page has chosen another theme than the one applied (`palette::follow` then re-applies
/// even when light/dark is unchanged; the page signals the change through the appearance event).
pub fn theme_changed() -> bool {{
    APPLIED.load(std::sync::atomic::Ordering::Relaxed) != chosen_index()
}}

/// Whether the user asked for less motion (the browser's `prefers-reduced-motion: reduce`; never off the web).
pub fn reduced_motion() -> bool {{
    #[cfg(target_family = "wasm")]
    {{
        use wasm_bindgen::{{JsCast, JsValue}};
        let global = js_sys::global();
        let mm = js_sys::Reflect::get(&global, &JsValue::from_str("matchMedia")).ok().and_then(|f| f.dyn_into::<js_sys::Function>().ok());
        if let Some(mql) = mm.and_then(|f| f.call1(&global, &JsValue::from_str("(prefers-reduced-motion: reduce)")).ok()) {{
            return js_sys::Reflect::get(&mql, &JsValue::from_str("matches")).ok().and_then(|v| v.as_bool()).unwrap_or(false);
        }}
    }}
    false
}}

fn easing(b: [f32; 4], fallback: gpui_kit::base::Easing) -> gpui_kit::base::Easing {{
    gpui_kit::base::Easing::cubic_bezier(b[0], b[1], b[2], b[3]).unwrap_or(fallback)
}}

/// The chosen theme's colours, corners, shadows and motion (called at the end of `palette::apply_theme`).
/// The UI font follows in `ui_fonts::ensure` (palette::apply_theme): the theme's TTFs are fetched from the bundle.
pub fn apply_theme(theme: &mut gpui_kit::component::Theme, is_dark: bool) {{
    let i = chosen_index();
    APPLIED.store(i, std::sync::atomic::Ordering::Relaxed);
    let t = &THEMES[i];
    let k = if is_dark {{ &t.dark }} else {{ &t.light }};
    let (normal, hover, text) = (color_of(k.primary), color_of(k.primary_hover), color_of(k.on_primary));
    theme.primary = normal;
    theme.primary_hover = hover;
    theme.primary_active = hover;
    theme.primary_foreground = text;
    theme.button_primary = normal;
    theme.button_primary_hover = hover;
    theme.button_primary_active = hover;
    theme.button_primary_foreground = text;
    theme.tokens.primary = normal.into();
    theme.tokens.primary_hover = hover.into();
    theme.tokens.primary_active = hover.into();
    theme.tokens.primary_foreground = text.into();
    theme.tokens.button_primary = normal.into();
    theme.tokens.button_primary_hover = hover.into();
    theme.tokens.button_primary_active = hover.into();
    theme.tokens.button_primary_foreground = text.into();
    theme.link = color_of(k.link);
    theme.link_hover = color_of(k.link);
    theme.link_active = color_of(k.link);
    // Surfaces, lines and selection from the tokens (chrome only: documents keep their own colours and fonts). The layer table of
    // build/office-perf/CONTRACT.md: bars, panels, menus and dialogs `surface`; the desk around pages/slides/cells `bg` (the
    // editor draws it with `muted`); text `text`, secondary text and icons `muted`; lines `border`; hover / selected `hover` / `sel`.
    let (bg, surface, surface2, border) = (color_of(k.bg), color_of(k.surface), color_of(k.surface2), color_of(k.border));
    let (ink, muted_ink, sel, hover_bg) = (color_of(k.text), color_of(k.muted), color_of(k.sel), color_of(k.hover));
    theme.background = surface;
    theme.foreground = ink;
    theme.muted = bg;
    theme.muted_foreground = muted_ink;
    theme.border = border;
    theme.window_border = border;
    theme.drag_border = color_of(k.focus);
    // gpui-component's `input` is the border of inputs, selects, checkboxes (their face is `background`).
    theme.input = border;
    theme.caret = ink;
    theme.popover = surface;
    theme.popover_foreground = ink;
    theme.accent = sel;
    theme.accent_foreground = ink;
    theme.secondary = surface2;
    theme.secondary_hover = hover_bg;
    theme.secondary_active = sel;
    theme.secondary_foreground = ink;
    theme.button = surface;
    theme.button_hover = hover_bg;
    theme.button_active = sel;
    theme.button_foreground = ink;
    theme.colors.list = surface;
    theme.list_hover = hover_bg;
    theme.list_even = surface2;
    theme.list_head = surface2;
    theme.list_active = sel;
    theme.list_active_border = normal;
    theme.table = surface;
    theme.table_hover = hover_bg;
    theme.table_even = surface2;
    theme.table_head = surface2;
    theme.table_head_foreground = muted_ink;
    theme.table_foot = surface2;
    theme.table_foot_foreground = muted_ink;
    theme.table_active = sel;
    theme.table_active_border = normal;
    theme.table_row_border = border;
    theme.title_bar = surface;
    theme.title_bar_border = border;
    theme.status_bar = surface;
    theme.status_bar_border = border;
    theme.sidebar = surface;
    theme.sidebar_border = border;
    theme.sidebar_foreground = ink;
    theme.sidebar_accent = sel;
    theme.sidebar_accent_foreground = ink;
    theme.sidebar_primary = normal;
    theme.sidebar_primary_foreground = text;
    theme.tab_bar = surface;
    theme.tab_bar_segmented = surface2;
    theme.tab = surface;
    theme.tab_active = surface;
    theme.tab_foreground = muted_ink;
    theme.tab_active_foreground = ink;
    theme.group_box = surface2;
    theme.group_box_foreground = ink;
    theme.accordion = surface;
    theme.description_list_label = surface2;
    theme.description_list_label_foreground = muted_ink;
    theme.skeleton = surface2;
    theme.overlay = color_of(k.text).opacity(0.4);
    theme.selection = sel;
    theme.scrollbar = gpui::transparent_black();
    theme.scrollbar_thumb = muted_ink.opacity(0.45);
    theme.scrollbar_thumb_hover = muted_ink.opacity(0.7);
    theme.switch = border;
    theme.slider_bar = normal;
    theme.slider_thumb = surface;
    theme.progress_bar = normal;
    theme.ring = color_of(k.focus);
    theme.danger = color_of(k.bad);
    theme.danger_hover = color_of(k.bad);
    theme.danger_active = color_of(k.bad);
    theme.warning = color_of(k.warn);
    theme.warning_hover = color_of(k.warn);
    theme.warning_active = color_of(k.warn);
    theme.success = color_of(k.ok);
    theme.success_hover = color_of(k.ok);
    theme.success_active = color_of(k.ok);
    theme.radius = px(t.radius);
    theme.radius_lg = px(t.radius_lg);
    theme.shadow = t.shadows;
    let m = &mut theme.motion;
    let reduce = reduced_motion();
    m.duration_fast = std::time::Duration::from_millis(t.dur_fast);
    m.duration_normal = std::time::Duration::from_millis(if reduce {{ t.dur_fast }} else {{ t.dur_base }});
    m.duration_slow = std::time::Duration::from_millis(if reduce {{ t.dur_fast }} else {{ t.dur_slow }});
    let linear = [0.0, 0.0, 1.0, 1.0];
    m.easing_move = easing(t.ease_standard, m.easing_move.clone());
    m.easing_enter = easing(if reduce {{ linear }} else {{ t.ease_enter }}, m.easing_enter.clone());
    m.easing_exit = easing(if reduce {{ linear }} else {{ t.ease_exit }}, m.easing_exit.clone());
    // The components' resolved tokens are the colours just set (primary and all).
    theme.tokens = theme.colors.into();
}}

/// The XploreSuite mark for `size` logical pixels (GPUI rasterises an SVG at twice its own size).
pub fn mark(size: f32) -> std::sync::Arc<Image> {{
    static CACHE: std::sync::OnceLock<std::sync::Mutex<std::collections::HashMap<(u32, bool), std::sync::Arc<Image>>>> = std::sync::OnceLock::new();
    let w = size.ceil().max(1.0) as u32;
    let d = dark();
    let mut cache = CACHE.get_or_init(Default::default).lock().unwrap_or_else(|e| e.into_inner());
    cache
        .entry((w, d))
        .or_insert_with(|| std::sync::Arc::new(Image::from_bytes(ImageFormat::Svg, (if d {{ MARK_DARK_SVG }} else {{ MARK_SVG }}).replace("{{W}}", &w.to_string()).into_bytes())))
        .clone()
}}

/// Mark + name, `size` the mark's height in pixels.
fn lockup(size: f32) -> Div {{
    h_flex()
        .items_center()
        .gap(px(size * 0.3))
        .child(img(mark(size)).size(px(size)).flex_none())
        .child(
            h_flex()
                .text_size(px(size * 0.8))
                .text_color(ink())
                .child(div().font_weight(WORDMARK_WEIGHTS[0]).child(WORDMARK[0]))
                .child(div().font_weight(WORDMARK_WEIGHTS[1]).child(WORDMARK[1])),
        )
}}

/// The start screen's brand block (mark, name and products; the About dialog alone credits ibisOffice).
pub fn start_brand() -> Stateful<Div> {{
    v_flex()
        .id("start-app-logo")
        .w_full()
        .items_end()
        .gap_1()
        .child(lockup(44.0))
        .child(div().text_color(muted()).text_size(px(15.)).child(PRODUCTS_LINE))
}}

/// The product name under a new-document tile of the start screen.
pub fn tile_caption(kind: ibis_formats::Kind) -> Div {{
    let label = match kind {{
        ibis_formats::Kind::Document => SHORT_DOCS,
        ibis_formats::Kind::Workbook => SHORT_SHEETS,
        ibis_formats::Kind::Presentation => SHORT_SLIDES,
        _ => "",
    }};
    div().w_full().mt_1().flex().justify_center().text_size(px(13.)).text_color(ink()).child(label)
}}

/// The About dialog's XploreSuite heading (above the "Powered by ibisOffice" credit).
pub fn about_brand() -> Div {{
    v_flex().items_center().gap_1().mb_3().child(lockup(30.0)).child(div().text_size(px(12.)).text_color(muted()).child(PRODUCTS_LINE))
}}

/// The About dialog's AGPL source offer: tokens.sourceUrl.
pub fn source_link() -> Stateful<Div> {{
    v_flex()
        .id("about-source")
        .items_center()
        .mt_2()
        .text_size(px(12.))
        .child(div().text_color(muted()).child("Source code (AGPL-3.0):"))
        .child(div().text_color(primary()).cursor_pointer().child(SOURCE_URL))
        .on_click(|_, _, cx| crate::external::open_url(SOURCE_URL, cx))
}}
'''


def doc_model_module(ctx):
    t = ctx.tokens
    return f'''// SPDX-License-Identifier: AGPL-3.0-only
// GENERATED by tools/apply-brand.py (tools/brand_targets/ibis.py) from brand/brand.json. Do not edit.
//! The product name for every layer below the window (ibis-doc-model is the lowest crate the formats, the
//! base and the shell share): the application name written into saved files (docProps/app.xml Application,
//! core.xml's default creator, ODF meta:generator, HTML generator, the XLS writer's user) and the `{{app}}`
//! of the UI text tables (ibis-office-base/i18n), and the product's version.

/// tokens.name
pub const APP_NAME: &str = {rust_str(t["name"])};

/// tokens.version: the product's version (the editor's About dialog; the office bundle's manifest, tools/package-office.sh).
pub const VERSION: &str = {rust_str(t["version"])};
'''


def glue_js(ctx):
    home = {a["id"]: a["href"] for a in ctx.tokens["apps"] if a["id"] in ("docs", "sheets", "slides")}
    return (_GLUE.replace("/*__XS_THEME_BOOT__*/", ctx.th.boot_js())
            .replace("__XS_OFFICE_HOME__", json.dumps(home, sort_keys=True)))


_GLUE = """/* SPDX-License-Identifier: AGPL-3.0-only
 * GENERATED by tools/apply-brand.py (its office target). Do not edit.
 * XploreSuite glue for the office web editor; loaded by index.html after xs-shell.js, before main.js.
 *  - The bar's section (Docs / Sheets / Slides, labels from tokens.apps) follows the document type:
 *    ?new=<ext> at start, then the file name the editor puts in document.title ("name.xlsx - <product name>").
 *    The shell then sets the tab title to "<Section> · XploreSuite".
 *  - The editor's light/dark follows the product theme ('xs-theme', the bar's toggle), and its theme
 *    (colours, corners, motion: ThemeTokens in the office shell's xploresuite.rs) follows the
 *    chosen one (<html data-xs-theme>, 'xs-style', set in Settings > Appearance of the web app). The
 *    theme boot at the top sets the attributes before the editor starts; afterwards every change
 *    (this tab or another) reaches the editor as the appearance 'change' event below, on which
 *    palette::follow re-reads data-xs-theme (xploresuite::theme_changed).
 *  - The first-run font download prompt (a Japanese font list fetched from GitHub) is off unless ?fd=1.
 *  - Office is part of Files: opened inside XploreSuite Files (index.html?host=1 in an iframe of the webmail), the page
 *    shows no bar of its own (the Files page around it has it). Opened directly (/office/), it goes to the office start
 *    view in Files (the docs/sheets/slides hrefs of brand.json); ?new=<ext> there makes a new file in Files.
 *    ?standalone=1 keeps the page (and its bar) where it is: screenshots, tests.
 */
/*__XS_THEME_BOOT__*/
(function () {
  'use strict';
  var params = new URLSearchParams(location.search);
  var HOME = __XS_OFFICE_HOME__;
  var framed = false;
  try { framed = window.parent !== window; } catch (e) { framed = true; }
  if (params.get('host') === '1' && framed) {
    // The shell sees this and mounts no bar; the canvas starts at the top of the frame.
    window.XploreSuiteShell = { embedded: true, tokens: { apps: [] }, setSection: function () {} };
    document.documentElement.style.setProperty('--xs-bar-h', '0px');
  } else if (!framed && params.get('standalone') !== '1') {
    var kind = (params.get('new') || '').toLowerCase();
    var target = HOME[{ docx: 'docs', xlsx: 'sheets', pptx: 'slides' }[kind] || 'docs'];
    if (target) {
      location.replace(target + (kind && HOME[{ docx: 'docs', xlsx: 'sheets', pptx: 'slides' }[kind]] ? (target.indexOf('?') < 0 ? '?' : '&') + 'new=' + encodeURIComponent(kind) : ''));
      return;
    }
  }
  if (!params.has('fd')) {
    window.xsOfficeOptions = Object.assign({ fd: false }, window.xsOfficeOptions || {});
  }
  // One product-wide theme ('xs-theme': system | light | dark, set by the bar's toggle; 'xs-style': theme id). GPUI's web platform reads the
  // appearance from matchMedia('(prefers-color-scheme: dark)') and its 'change' event; answer that query with the
  // product preference so the editor follows the bar's toggle without a wasm hook.
  (function () {
    var realMM = window.matchMedia && window.matchMedia.bind(window);
    if (!realMM) return;
    var Q = /prefers-color-scheme:\\s*dark/;
    var sys = realMM('(prefers-color-scheme: dark)');
    function pref() { try { return localStorage.getItem('xs-theme') || 'system'; } catch (e) { return 'system'; } }
    function isDark() { var p = pref(); return p === 'dark' || (p !== 'light' && sys.matches); }
    var mql = new EventTarget();
    Object.defineProperty(mql, 'matches', { get: isDark });
    mql.media = '(prefers-color-scheme: dark)';
    mql.onchange = null;
    mql.addListener = function (f) { mql.addEventListener('change', f); };
    mql.removeListener = function (f) { mql.removeEventListener('change', f); };
    function themeAttr() { return document.documentElement.getAttribute('data-xs-theme') || ''; }
    var last = isDark() + '|' + themeAttr();
    function fire() {
      var d = isDark();
      var now = d + '|' + themeAttr();
      if (now === last) return;
      last = now;
      var e = new Event('change'); e.matches = d; e.media = mql.media;
      mql.dispatchEvent(e);
      if (typeof mql.onchange === 'function') mql.onchange(e);
    }
    sys.addEventListener('change', fire);
    window.addEventListener('xs-themechange', fire);
    // The shell applies a change from another tab before its own event; storage events from it come here too.
    window.addEventListener('storage', function (e) { if (!e.key || e.key === 'xs-theme' || e.key === 'xs-style') setTimeout(fire, 0); });
    window.matchMedia = function (q) { return Q.test(String(q)) ? mql : realMM(q); };
  })();
  var EXT = {
    docx: 'docs', doc: 'docs', docm: 'docs', dotx: 'docs', odt: 'docs', rtf: 'docs', txt: 'docs', jtd: 'docs', pdf: 'docs',
    xlsx: 'sheets', xls: 'sheets', xlsm: 'sheets', xltx: 'sheets', ods: 'sheets', csv: 'sheets',
    pptx: 'slides', ppt: 'slides', pptm: 'slides', potx: 'slides', odp: 'slides'
  };
  var pending = null;
  function setApp(id) {
    var S = window.XploreSuiteShell;
    if (!S) { pending = id; return; }
    var app = (S.tokens.apps || []).filter(function (a) { return a.id === id; })[0];
    if (app) S.setSection(app.label);
  }
  function fromName(name) {
    var m = /\\.([A-Za-z0-9]+)(?:\\s+-\\s+[^.]*)?\\s*$/.exec(name || '');
    if (m && EXT[m[1].toLowerCase()]) return EXT[m[1].toLowerCase()];
    // Untitled new documents without an extension (the editor's untitled names: "Book1", "Presentation", "プレゼンテーション").
    if (/^Book\\d*(?:\\s|:|$)/.test(name)) return 'sheets';
    if (/^(?:Presentation|\u30d7\u30ec\u30bc\u30f3\u30c6\u30fc\u30b7\u30e7\u30f3)\\d*(?:\\s|:|$)/.test(name)) return 'slides';
    return undefined;
  }
  var start = params.get('new');
  if (start && EXT[start.toLowerCase()]) pending = EXT[start.toLowerCase()];
  // The editor sets document.title (GPUI's window title); read it on its way in, before the shell replaces it.
  var desc = Object.getOwnPropertyDescriptor(Document.prototype, 'title');
  if (desc && desc.set && desc.get) {
    Object.defineProperty(document, 'title', {
      configurable: true,
      get: function () { return desc.get.call(this); },
      set: function (v) {
        var id = fromName(String(v));
        if (id) setApp(id);
        desc.set.call(this, v);
      }
    });
  }
  function flush() { if (pending) { var id = pending; pending = null; setApp(id); } }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', flush); else flush();
  window.addEventListener('load', flush);
})();
"""


def manifest(ctx):
    t = ctx.tokens
    L = t["colors"]["light"]
    m = {
        "name": t["name"] + " " + " · ".join(t["products"][k][len(t["name"]):].strip() for k in ("docs", "sheets", "slides")),
        "short_name": t["products"]["docs"],
        "start_url": "../",
        "scope": "../",
        "display": "standalone",
        "background_color": L["ground"],
        "theme_color": t["colors"]["accents"]["navy"]["color"],  # the fixed brand navy (not themed)
        "icons": [
            {"src": "icon-192.png", "sizes": "192x192", "type": "image/png"},
            {"src": "icon-512.png", "sizes": "512x512", "type": "image/png"},
            {"src": "favicon.svg", "sizes": "any", "type": "image/svg+xml"},
        ],
    }
    return json.dumps(m, indent=2, ensure_ascii=False) + "\n"


def document_font(ctx):
    """brand.json office.documentFont: the typeface id and its family (new documents' text font)."""
    t = ctx.tokens
    tid = t["office"]["documentFont"]
    return tid, t["typefaces"][tid]["family"]


def calc_module(ctx):
    tid, family = document_font(ctx)
    return f'''// SPDX-License-Identifier: AGPL-3.0-only
// GENERATED by tools/apply-brand.py (tools/brand_targets/ibis.py) from brand/brand.json. Do not edit.
//! The product settings the lowest crates read (ibis-calc is below the formats and the shell).

/// brand.json office.documentFont: the family new documents, sheets and presentations are written in where the locale needs no other
/// script (`regional`). Its TrueType faces ship in the office bundle (office/asset/ui-fonts/{tid}/, tools/office-ui-fonts.py).
pub const DOCUMENT_FONT: &str = {rust_str(family)};

/// The typeface id of [`DOCUMENT_FONT`] (its folder under the bundle's assets/ui-fonts/).
pub const DOCUMENT_FONT_ID: &str = {rust_str(tid)};
'''


def apply(ctx):
    ctx.copy_bundle(f"{WWW}/xploresuite", keep=("xs-office-glue.js", "manifest.webmanifest"))
    ctx.write(f"{WWW}/xploresuite/xs-office-glue.js", glue_js(ctx))
    ctx.write(f"{WWW}/xploresuite/manifest.webmanifest", manifest(ctx))
    ctx.write(f"{I}/crates/ibis-office-shell/src/xploresuite.rs", rust_module(ctx))
    ctx.write(f"{I}/crates/ibis-doc-model/src/xploresuite_brand.rs", doc_model_module(ctx))
    ctx.write(f"{I}/crates/ibis-calc/src/xploresuite_brand.rs", calc_module(ctx))
