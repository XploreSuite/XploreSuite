// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (c) ibis inc.
// Additional terms under AGPL-3.0 section 7(b): see NOTICE.
//! Shared editing-caret timing, refreshed twice per second only while painted, and only for [`BLINK_FOR`] after the caret last
//! moved: then it stays shown and the window is not drawn again for it (an idle editor costs no frames; as GTK's
//! gtk-cursor-blink-timeout).
use gpui_kit::*;
use std::{
    cell::{Cell, RefCell},
    rc::Rc,
    time::Duration,
};
struct Blink {
    activity: String,
    changed: Rc<Cell<crate::clock::Instant>>,
    seen: Rc<Cell<crate::clock::Instant>>,
    /// The refreshing task is running (it ends when the caret is no longer painted, or has stopped blinking).
    running: Rc<Cell<bool>>,
    task: Option<Task<()>>,
}

/// How long a caret blinks after it last moved (typing, a click, an arrow key); then it stays shown.
pub const BLINK_FOR: Duration = Duration::from_secs(10);

/// Whether the caret is shown `since` its last move, and whether it still blinks (needs the window drawn again).
pub fn phase(since: Duration) -> (bool, bool) {
    if since >= BLINK_FOR {
        (true, false)
    } else {
        (since.as_millis() % 1000 < 500, true)
    }
}
pub fn visible(activity: impl Into<String>, window: &mut Window, cx: &mut App) -> bool {
    // In a window that is not active (another window, or on the web another frame or tab, has the keys) the caret is hidden and
    // asks for no frames; the window is drawn again when it becomes active.
    if !window.is_window_active() {
        return false;
    }
    let activity = activity.into();
    let state = window.use_keyed_state("editing-caret-clock", cx, |_, _| {
        RefCell::new(Blink {
            activity: String::new(),
            changed: Rc::new(Cell::new(crate::clock::Instant::now())),
            seen: Rc::new(Cell::new(crate::clock::Instant::now())),
            running: Rc::new(Cell::new(false)),
            task: None,
        })
    });
    let mut state = state.read(cx).borrow_mut();
    if state.activity != activity {
        state.activity = activity;
        state.changed.set(crate::clock::Instant::now());
    }
    let (shown, blinking) = phase(state.changed.get().elapsed());
    if blinking && (!state.running.get() || state.seen.get().elapsed() > Duration::from_millis(1100)) {
        let (seen, changed, running) = (state.seen.clone(), state.changed.clone(), state.running.clone());
        running.set(true);
        state.task = Some(window.spawn(cx, async move |cx| {
            loop {
                cx.background_executor()
                    .timer(Duration::from_millis(500))
                    .await;
                if seen.get().elapsed() > Duration::from_millis(1100) {
                    break;
                }
                // Drawn once more after it stops blinking, so that it is left shown.
                let still = phase(changed.get().elapsed()).1;
                if cx.update(|w, _| w.refresh()).is_err() || !still {
                    break;
                }
            }
            running.set(false);
        }));
    }
    state.seen.set(crate::clock::Instant::now());
    shown
}

#[derive(IntoElement)]
pub struct Caret {
    child: Div,
    activity: String,
    focus: FocusHandle,
}
pub fn element(child: Div, activity: impl Into<String>, focus: FocusHandle) -> Caret {
    Caret {
        child,
        activity: activity.into(),
        focus,
    }
}
impl RenderOnce for Caret {
    fn render(self, w: &mut Window, cx: &mut App) -> impl IntoElement {
        self.child.opacity(
            if self.focus.is_focused(w) && visible(self.activity, w, cx) {
                1.
            } else {
                0.
            },
        )
    }
}

/// The colour of an editing caret over `background` (the colour under it: a shape's fill, a slide's or a page's, a cell's), `fallback` when that is not known:
/// black over a light one, white over a dark one (Rec.709 luma, [`xs_doc_model::Rgb::caret_over`]). It does not follow the appearance of the screen (a dark
/// screen has white slides, pages and cells all the same): all three formats' own-drawn carets take it.
pub fn color_over(background: Option<xs_doc_model::Rgb>, fallback: xs_doc_model::Rgb) -> Hsla {
    rgb(background.unwrap_or(fallback).caret_over().0).into()
}

/// `color_over` for a background that is a theme colour (the formula bar's, a field's): the colour of the caret over it.
pub fn color_over_theme(background: Hsla) -> Hsla {
    let c: Rgba = background.into();
    let byte = |v: f32| (v.clamp(0.0, 1.0) * 255.0).round() as u8;
    color_over(Some(xs_doc_model::Rgb::from_rgb(byte(c.r), byte(c.g), byte(c.b))), xs_doc_model::Rgb::WHITE)
}

#[cfg(test)]
mod tests {
    use super::*;

    /// Half a second shown, half hidden, for ten seconds after the caret moved; then shown, with no more frames asked for.
    #[::core::prelude::v1::test] // not gpui's #[test] (gpui_kit::* brings it in)
    fn the_caret_blinks_then_rests_shown() {
        assert_eq!(phase(Duration::from_millis(0)), (true, true));
        assert_eq!(phase(Duration::from_millis(499)), (true, true));
        assert_eq!(phase(Duration::from_millis(500)), (false, true));
        assert_eq!(phase(Duration::from_millis(9_999)), (false, true));
        assert_eq!(phase(BLINK_FOR), (true, false));
        assert_eq!(phase(Duration::from_secs(600)), (true, false));
    }
}
