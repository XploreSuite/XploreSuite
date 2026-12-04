// SPDX-License-Identifier: AGPL-3.0-only
//! XploreSuite: the title row's controls as data for a host that draws them in its own header (`ui.titleRow: false`; the
//! `chrome` event and `IbisOfficeHandle.command` of build/office-perf/CONTRACT.md).
//!
//! `SlideEditor::chrome_controls` collects undo, redo, the format's mode button (the slide show with its start menu, or the one
//! that closes the master view / header and footer / design mode), Draw, the comments, the format's panes and the sidebar, with
//! the very handlers, enabled and on states the title row used (`chrome.rs` `render_title_row`, the formats' `title_mode_control`,
//! `show_comments`, `title_buttons`). The state goes to the host when it changed (`host_sync_chrome`, called as the window is
//! drawn: at most once a frame), and `host_command` runs a control by its id through `chrome::dispatch`, as a press of the button.

use std::rc::Rc;

use gpui_kit::*;

use crate::chrome::{Handler, MenuEntry};
use crate::editor::SlideEditor;
use crate::format::with_format;
use crate::host::{self, HostEvent};
use crate::i18n::text;

/// Whether the editor draws its title row: not when the host draws its own header (`ui.titleRow: false`).
pub fn title_row_shown() -> bool {
    !host::is_connected() || host::options().title_row
}

/// One item of a split button's menu.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct ChromeMenuItem {
    pub id: String,
    pub label: String,
    pub enabled: bool,
}

/// One control of the host's header (`ChromeControl` of office-host.ts).
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct ChromeControl {
    pub id: String,
    pub label: String,
    /// The Material symbol the editor draws (the host's fallback icon).
    pub icon: String,
    pub enabled: bool,
    /// A toggle's state; `None` for an action.
    pub on: Option<bool>,
    pub menu: Vec<ChromeMenuItem>,
}

/// The header's controls (`ChromeState` of office-host.ts).
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct ChromeState {
    pub kind: &'static str,
    /// Undo, redo, then the format's mode button (presentation: the slide show, or close the master view).
    pub primary: Vec<ChromeControl>,
    /// Draw, comments, the format's panes (`pane:*`), the sidebar.
    pub secondary: Vec<ChromeControl>,
}

/// A format's mode button as data (`FormatEditor::title_mode_control`).
pub struct ModeControl {
    /// `slideshow`, `closeMaster` (a presentation's master / notes formatting views) or `closeMode` (a document's header and
    /// footer, a workbook's design mode).
    pub id: &'static str,
    pub label: SharedString,
    pub icon: &'static str,
    pub enabled: bool,
    pub handler: Handler,
    /// The split button's menu (the slide show's ways to start), in the menu's order: (host id, the menu's entry).
    pub menu: Vec<(String, MenuEntry)>,
}

/// The controls with what runs them (the ids of the controls and of their menus' items).
pub struct ChromeControls {
    pub state: ChromeState,
    pub handlers: Vec<(String, Option<Handler>)>,
}

/// The host id of a format pane's title button (`TitleButton::id`): `pane:<name>`.
pub fn pane_id(button_id: &str) -> String {
    let name = match button_id {
        "outline" => "navigation",
        "notes-pane" => "notes",
        other => other,
    };
    format!("pane:{name}")
}

/// `entries` (a split button's menu) as items with ids `<prefix>:<n>`-free names: the caller gives each top entry its id; a submenu's
/// items take the submenu's id with `:<index>` and the label `Submenu › Item`. Separators are dropped.
pub fn flatten_menu(entries: Vec<(String, MenuEntry)>) -> Vec<(ChromeMenuItem, Option<Handler>)> {
    let mut out = Vec::new();
    for (id, entry) in entries {
        match entry {
            MenuEntry::Item(item) => {
                let handler = if item.disabled { None } else { item.handler.clone() };
                out.push((ChromeMenuItem { id, label: item.label.to_string(), enabled: handler.is_some() }, handler));
            }
            MenuEntry::Submenu(sub) => {
                for (i, child) in sub.items.into_iter().filter(|e| matches!(e, MenuEntry::Item(_))).enumerate() {
                    if let MenuEntry::Item(item) = child {
                        let handler = if item.disabled { None } else { item.handler.clone() };
                        out.push((ChromeMenuItem { id: format!("{id}:{i}"), label: format!("{} › {}", sub.label, item.label), enabled: handler.is_some() }, handler));
                    }
                }
            }
            _ => {}
        }
    }
    out
}

fn control(id: impl Into<String>, label: impl Into<SharedString>, icon: &str, handler: Option<Handler>, on: Option<bool>) -> (ChromeControl, Option<Handler>) {
    let label: SharedString = label.into();
    (ChromeControl { id: id.into(), label: label.to_string(), icon: icon.to_string(), enabled: handler.is_some(), on, menu: Vec::new() }, handler)
}

impl SlideEditor {
    /// The header's controls now (`None` with no document: the start view has none).
    pub fn chrome_controls(&self) -> Option<ChromeControls> {
        if !self.has_document {
            return None;
        }
        let kind = match ibis_formats::Kind::of(self.presentation()) {
            ibis_formats::Kind::Document | ibis_formats::Kind::Pdf => "docx",
            ibis_formats::Kind::Workbook => "xlsx",
            ibis_formats::Kind::Presentation => "pptx",
        };
        let mut handlers: Vec<(String, Option<Handler>)> = Vec::new();
        let mut push = |list: &mut Vec<ChromeControl>, (c, h): (ChromeControl, Option<Handler>)| {
            handlers.push((c.id.clone(), h));
            list.push(c);
        };
        // The left group: as the title row's undo and redo (`render_title_row`).
        let mut primary = Vec::new();
        let can_undo = self.document.can_undo() && !self.loading;
        let can_redo = self.document.can_redo() && !self.loading;
        push(&mut primary, control("undo", text("_shell.undo-z"), "undo", can_undo.then(|| -> Handler { Rc::new(|this: &mut SlideEditor, window, cx| this.undo(&crate::actions::Undo, window, cx)) }), None));
        push(&mut primary, control("redo", text("_shell.redo-z"), "redo", can_redo.then(|| -> Handler { Rc::new(|this: &mut SlideEditor, window, cx| this.redo(&crate::actions::Redo, window, cx)) }), None));
        let mut menu_handlers = Vec::new();
        if let Some(mode) = with_format!(self, title_mode_control(self)) {
            let menu = flatten_menu(mode.menu);
            let mut c = ChromeControl { id: mode.id.to_string(), label: mode.label.to_string(), icon: mode.icon.to_string(), enabled: mode.enabled, on: None, menu: Vec::new() };
            for (item, handler) in menu {
                // A disabled split button's menu is disabled too (the pill's ▾ is).
                let handler = handler.filter(|_| mode.enabled);
                c.menu.push(ChromeMenuItem { enabled: handler.is_some(), ..item.clone() });
                menu_handlers.push((item.id, handler));
            }
            push(&mut primary, (c, mode.enabled.then_some(mode.handler)));
        }
        // The right group: Draw, the comments, the format's panes, the sidebar (the title row's order).
        let mut secondary = Vec::new();
        let ink_open = with_format!(self, ink_panel_open(self));
        let draw: Handler = Rc::new(move |this: &mut SlideEditor, window, cx| {
            if this.dialog_is_modal() {
                return;
            }
            if with_format!(this, ink_panel_open(this)) {
                with_format!(this, close_ink_panel(this, cx));
            } else {
                this.close_menu(cx);
                this.open_ink_panel_from_title(window, cx);
            }
        });
        push(&mut secondary, control("draw", text(if ink_open { "_shell.hide-ink-panel" } else { "_shell.show-ink-panel" }), "draw", (!self.dialog_is_modal()).then_some(draw), Some(ink_open)));
        let (comments_on, comments) = match with_format!(self, show_comments(self)) {
            Some((on, handler)) => (on, Some(handler)),
            None => (false, None),
        };
        push(&mut secondary, control("comments", text(if comments_on { "_shell.hide-comments" } else { "_shell.show-comments" }), "comment", comments, Some(comments_on)));
        for b in with_format!(self, title_buttons(self)) {
            push(&mut secondary, control(pane_id(b.id), text(b.tooltip), b.icon, Some(b.handler), Some(b.on)));
        }
        let pane = self.right_pane;
        push(
            &mut secondary,
            control(
                "sidebar",
                text(if pane.shown { "_shell.hide-sidebar" } else { "view.sidebar" }),
                "dock_to_left",
                pane.available.then(|| -> Handler { Rc::new(|this: &mut SlideEditor, window, cx| this.toggle_sidebar(window, cx)) }),
                Some(pane.shown),
            ),
        );
        handlers.extend(menu_handlers);
        Some(ChromeControls { state: ChromeState { kind, primary, secondary }, handlers })
    }

    /// Tell the host the header's controls when they changed since the last time (called each time the window is drawn, after the
    /// sidebar is: the sidebar's toggle reads what it drew). Nothing before a document is loaded.
    pub(crate) fn host_sync_chrome(&mut self) {
        if !host::is_connected() {
            return;
        }
        let Some(controls) = self.chrome_controls() else { return };
        if self.host.chrome_sent.as_ref() != Some(&controls.state) {
            self.host.chrome_sent = Some(controls.state.clone());
            host::emit(HostEvent::Chrome(controls.state));
        }
    }

    /// The host runs a control of its header (`IbisOfficeHandle.command`): the same handler as the title row's button, or as a row of
    /// its menu. An unknown id, or a control that is disabled now, does nothing. True when something ran.
    pub fn host_command(&mut self, id: &str, window: &mut Window, cx: &mut Context<Self>) -> bool {
        // The pane toggles are decided from what the sidebar drew last; a command between two frames uses that, as a click does.
        let Some(controls) = self.chrome_controls() else { return false };
        let Some(handler) = controls.handlers.into_iter().find(|(c, _)| c == id).and_then(|(_, h)| h) else { return false };
        crate::chrome::dispatch(&handler, self, window, cx);
        cx.notify();
        true
    }

    /// The host renamed the file (its header's inline rename): the document's name and the window's title follow. The format is
    /// not read again from the new name (the document is what it is), and the version is the same (a rename keeps the blob).
    pub fn host_set_name(&mut self, name: &str, window: &mut Window, cx: &mut Context<Self>) {
        let name = name.trim();
        if name.is_empty() || name.chars().count() > 255 || name.contains(['/', '\\']) || name.chars().any(char::is_control) {
            return;
        }
        if self.file_name.as_ref().is_some_and(|n| n.as_ref() == name) {
            return;
        }
        self.file_name = Some(SharedString::from(name.to_string()));
        if self.has_document {
            window.set_window_title(&format!("{name} - {}", crate::xploresuite::NAME));
        }
        cx.notify();
    }
}

// ----- Where the chrome's layers are (the colour test's legitimate layout query) ------------------------------------------

thread_local! {
    static LAYERS: std::cell::RefCell<Vec<(&'static str, Bounds<Pixels>)>> = const { std::cell::RefCell::new(Vec::new()) };
}

/// A frame begins: the layers are noted again as they are painted (a bar not drawn this frame is not listed).
pub(crate) fn clear_layers() {
    LAYERS.with(|l| l.borrow_mut().clear());
}

/// An element (absolute, filling its positioned parent) that notes where the layer `name` was painted.
pub(crate) fn layer(name: &'static str) -> impl IntoElement {
    crate::editor::bounds_observer(move |bounds, _, _| {
        LAYERS.with(|l| {
            let mut l = l.borrow_mut();
            l.retain(|(n, _)| *n != name);
            l.push((name, bounds));
        })
    })
}

/// The layers painted last (`menuBar`, `toolbar`, `statusBar`, `desk`), in the window's logical pixels (CSS px in the browser),
/// as JSON: `{"menuBar":{"x":0,"y":0,"w":800,"h":28}, ...}`.
pub fn layers_json() -> String {
    LAYERS.with(|l| {
        let parts: Vec<String> = l
            .borrow()
            .iter()
            .map(|(name, b)| format!("\"{name}\":{{\"x\":{},\"y\":{},\"w\":{},\"h\":{}}}", f32::from(b.origin.x), f32::from(b.origin.y), f32::from(b.size.width), f32::from(b.size.height)))
            .collect();
        format!("{{{}}}", parts.join(","))
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[::core::prelude::v1::test] // not gpui's #[test] (gpui_kit::* brings it in)
    fn pane_ids_are_the_contract_names() {
        assert_eq!(pane_id("outline"), "pane:navigation");
        assert_eq!(pane_id("notes-pane"), "pane:notes");
        assert_eq!(pane_id("other"), "pane:other");
    }

    #[::core::prelude::v1::test] // not gpui's #[test] (gpui_kit::* brings it in)
    fn a_menu_is_flattened_with_its_submenus() {
        let h: Handler = Rc::new(|_, _, _| {});
        let entries = vec![
            ("slideshow:fromStart".to_string(), crate::chrome::MenuItem::new("a", "From the start").on({ let h = h.clone(); move |e, w, c| h(e, w, c) }).into()),
            ("sep".to_string(), MenuEntry::Separator),
            ("slideshow:custom".to_string(), crate::chrome::Submenu::new("s", "filter_none", "Custom", vec![crate::chrome::MenuItem::new("b", "One").into(), MenuEntry::Separator, crate::chrome::MenuItem::new("c", "Two").on(move |e, w, c| h(e, w, c)).into()]).into()),
        ];
        let flat = flatten_menu(entries);
        let ids: Vec<_> = flat.iter().map(|(i, _)| (i.id.as_str(), i.label.as_str(), i.enabled)).collect();
        assert_eq!(ids, vec![("slideshow:fromStart", "From the start", true), ("slideshow:custom:0", "Custom › One", false), ("slideshow:custom:1", "Custom › Two", true)]);
    }
}
