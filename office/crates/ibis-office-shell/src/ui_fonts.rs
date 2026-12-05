// SPDX-License-Identifier: AGPL-3.0-only
//! XploreSuite: the chrome's font is the chosen theme's UI font (brand.json themes[].fonts.ui: Inter for Calm Indigo, IBM Plex
//! Sans for Crisp Grid, ...), and it changes with the theme.
//!
//! GPUI's text system reads TrueType, not the brand's woff2: tools/office-ui-fonts.py makes static TTF instances (400, 500, 600,
//! 700) of every UI typeface, which ship in the bundle under `assets/ui-fonts/<typeface id>/` and are fetched at run time, only
//! the family the chosen theme names, once (not compiled into the wasm). Until they arrive (or when they cannot be fetched) the
//! chrome keeps the bundled IBM Plex Sans; a family the text system already has (a desktop with it installed) is used at once.
//! The brand's document font (brand.json office.documentFont), which new files are written in, is fetched the same way.

use std::cell::RefCell;
use std::collections::HashSet;
use std::sync::OnceLock;

use gpui_kit::component::theme::Theme;
use gpui_kit::*;

/// The family bundled with the app (ibis-office-app's fonts/IBMPlexSans-Regular.ttf): the chrome's font until the theme's arrives.
pub const FALLBACK: &str = "IBM Plex Sans";
/// The weights tools/office-ui-fonts.py makes.
pub const WEIGHTS: [u16; 4] = [400, 500, 600, 700];

static ASSET_BASE: OnceLock<String> = OnceLock::new();

thread_local! {
    /// The typefaces asked for (each is fetched once; a failed fetch is forgotten so that a later theme change asks again).
    static REQUESTED: RefCell<HashSet<&'static str>> = RefCell::new(HashSet::new());
}

/// Where the bundle is served (the page's `<base>`, absolute): the fonts are at `<base>/assets/ui-fonts/`. Set once by the app's start.
pub fn set_asset_base(base: &str) {
    let _ = ASSET_BASE.set(base.trim_end_matches('/').to_string());
}

/// The file of `family` at `weight` (as tools/office-ui-fonts.py names it).
pub fn file_name(family: &str, weight: u16) -> String {
    format!("{}-{weight}.ttf", family.replace(' ', ""))
}

/// The address of a font file under the bundle at `base`.
pub fn url(base: &str, typeface_id: &str, family: &str, weight: u16) -> String {
    format!("{base}/assets/ui-fonts/{typeface_id}/{}", file_name(family, weight))
}

/// The family the chrome draws with now: the theme's when the text system has it (`loaded`), else the fallback.
pub fn family_for<'a>(theme_family: &'a str, loaded: &[String]) -> &'a str {
    if loaded.iter().any(|f| f.eq_ignore_ascii_case(theme_family)) { theme_family } else { FALLBACK }
}

/// The chrome's font follows the chosen theme (called whenever the theme is applied, and when its fonts arrive).
pub fn ensure(cx: &mut App) {
    if !cx.has_global::<Theme>() {
        return;
    }
    let tokens = crate::xploresuite::current();
    let loaded = cx.text_system().all_font_names();
    let family = family_for(tokens.ui_font, &loaded);
    if Theme::global(cx).font_family.as_ref() != family {
        Theme::global_mut(cx).font_family = SharedString::from(family.to_string());
        Theme::sync_base(cx);
        cx.refresh_windows();
    }
    if family != tokens.ui_font {
        fetch(tokens.ui_font_id, tokens.ui_font, cx);
    }
    // New documents are written in the brand's document font (xs_calc::regional): the text system needs its faces to draw them
    // and the PDF to embed them, whatever the theme.
    let document = xs_calc::xploresuite_brand::DOCUMENT_FONT;
    if family_for(document, &loaded) != document {
        fetch(xs_calc::xploresuite_brand::DOCUMENT_FONT_ID, document, cx);
    }
}

/// Fetches the typeface's weights from the bundle and gives them to the text system (once per typeface).
fn fetch(typeface_id: &'static str, family: &'static str, cx: &mut App) {
    let Some(base) = ASSET_BASE.get().cloned() else { return };
    if !REQUESTED.with(|r| r.borrow_mut().insert(typeface_id)) {
        return;
    }
    let client = cx.http_client();
    cx.spawn(async move |cx: &mut AsyncApp| {
        let addresses = WEIGHTS.map(|weight| url(&base, typeface_id, family, weight));
        let files = fetch_all(&addresses, |address| {
            let client = client.clone();
            async move {
                match client.get(&address, gpui_kit::http_client::AsyncBody::empty(), true).await {
                    Ok(response) if response.status().is_success() => {
                        let mut bytes = Vec::new();
                        futures::AsyncReadExt::read_to_end(&mut response.into_body(), &mut bytes).await.map_err(|e| e.to_string())?;
                        Ok(bytes)
                    }
                    Ok(response) => Err(response.status().to_string()),
                    Err(error) => Err(error.to_string()),
                }
            }
        })
        .await;
        let _ = cx.update(|cx| {
            if files.is_empty() {
                // Nothing came (offline, a bundle without the fonts): the fallback stays; a later theme change asks again.
                REQUESTED.with(|r| r.borrow_mut().remove(typeface_id));
                return;
            }
            crate::fonts_late::fonts_arrived(cx, &crate::fonts_late::Arrivals::default(), files);
            ensure(cx);
        });
    })
    .detach();
}

/// The files at `addresses`, all asked for at once (one round trip for the typeface's weights, not one after another), in their
/// order; one that fails or is empty is left out (logged), the others still count.
async fn fetch_all<F, Fut>(addresses: &[String], get: F) -> Vec<Vec<u8>>
where
    F: Fn(String) -> Fut,
    Fut: std::future::Future<Output = Result<Vec<u8>, String>>,
{
    let results = futures::future::join_all(addresses.iter().map(|address| get(address.clone()))).await;
    let mut files = Vec::new();
    for (address, result) in addresses.iter().zip(results) {
        match result {
            Ok(bytes) if !bytes.is_empty() => files.push(bytes),
            Ok(_) => log::warn!("UI font {address}: empty"),
            Err(error) => log::warn!("UI font {address}: {error}"),
        }
    }
    files
}

#[cfg(test)]
mod tests {
    use super::*;

    #[::core::prelude::v1::test] // not gpui's #[test] (gpui_kit::* brings it in)
    fn names_and_addresses_are_the_generators() {
        assert_eq!(file_name("IBM Plex Sans", 600), "IBMPlexSans-600.ttf");
        assert_eq!(url("https://x.example/office", "inter", "Inter", 400), "https://x.example/office/assets/ui-fonts/inter/Inter-400.ttf");
    }

    #[::core::prelude::v1::test] // not gpui's #[test] (gpui_kit::* brings it in)
    fn the_theme_font_once_loaded_else_the_fallback() {
        let loaded = vec!["IBM Plex Sans".to_string(), "inter".to_string()];
        assert_eq!(family_for("Inter", &loaded), "Inter");
        assert_eq!(family_for("Albert Sans", &loaded), FALLBACK);
    }

    /// The weights are asked for together: every request has started before any has answered; the answers keep their order, and
    /// a failed or empty one is left out without losing the others.
    #[::core::prelude::v1::test] // not gpui's #[test] (gpui_kit::* brings it in)
    fn the_weights_are_fetched_at_once() {
        use std::cell::{Cell, RefCell};
        use std::task::{Context, Poll};
        use std::future::Future as _;
        let started = RefCell::new(Vec::<String>::new());
        let answered = Cell::new(0usize);
        let release = Cell::new(false);
        let addresses = WEIGHTS.map(|w| url("https://x.example", "inter", "Inter", w));
        let get = |address: String| {
            started.borrow_mut().push(address.clone());
            let (release, answered) = (&release, &answered);
            futures::future::poll_fn(move |_| {
                if !release.get() {
                    return Poll::Pending;
                }
                answered.set(answered.get() + 1);
                Poll::Ready(match address.rsplit('-').next() {
                    Some("500.ttf") => Err("404 Not Found".to_string()),
                    Some("600.ttf") => Ok(Vec::new()),
                    _ => Ok(address.clone().into_bytes()),
                })
            })
        };
        let mut all = std::pin::pin!(fetch_all(&addresses, get));
        let mut context = Context::from_waker(futures::task::noop_waker_ref());
        assert!(all.as_mut().poll(&mut context).is_pending());
        assert_eq!(*started.borrow(), addresses.to_vec(), "every weight asked for before any answered");
        assert_eq!(answered.get(), 0);
        release.set(true);
        let Poll::Ready(files) = all.as_mut().poll(&mut context) else { panic!("all answered, still pending") };
        assert_eq!(files, vec![addresses[0].clone().into_bytes(), addresses[3].clone().into_bytes()]);
    }

    /// Every theme names a typeface whose TTFs tools/office-ui-fonts.py made (office/asset/ui-fonts/<id>/).
    #[::core::prelude::v1::test] // not gpui's #[test] (gpui_kit::* brings it in)
    fn every_theme_font_is_generated() {
        let dir = std::path::Path::new(env!("CARGO_MANIFEST_DIR")).join("../../asset/ui-fonts");
        let document = (xs_calc::xploresuite_brand::DOCUMENT_FONT_ID, xs_calc::xploresuite_brand::DOCUMENT_FONT);
        for (id, family) in crate::xploresuite::THEMES.iter().map(|t| (t.ui_font_id, t.ui_font)).chain([document]) {
            for w in WEIGHTS {
                let p = dir.join(id).join(file_name(family, w));
                assert!(p.exists(), "{id}: {} missing (run tools/office-ui-fonts.py)", p.display());
            }
        }
    }
}
