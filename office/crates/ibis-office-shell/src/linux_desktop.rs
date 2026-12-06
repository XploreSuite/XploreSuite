// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (c) ibis inc.
// Additional terms under AGPL-3.0 section 7(b): see NOTICE.
//! XploreSuite Office on the Linux desktop.
//!
//! - Its windows carry the app's id (X11's `WM_CLASS`, Wayland's app id
//!   `xploresuite-office`), which ties them to the app's `.desktop` entry
//!   (`StartupWMClass`), and the app's icon.
//! - Run from its AppImage (`APPIMAGE` and `APPDIR` set by its runtime,
//!   `crates/ibis-appimage`), the first start asks 「アプリの一覧に登録しますか？」;
//!   「はい」 writes the AppImage's `.desktop` entry (`xploresuite-office.desktop`, from `linux/ibisoffice.desktop`,
//!   with the AppImage as the command) to `~/.local/share/applications/`
//!   and its icons to `~/.local/share/icons/hicolor/`, which puts XploreSuite Office
//!   in the desktop's list of apps and in the 「別のアプリで開く」 list of the
//!   documents it opens (it does not become their default app); without the
//!   entry the dock shows no icon, so Help's "Add to List of Apps" asks again
//!   for who said no. The answer
//!   is kept in the settings (`app.linux-desktop`: `no`, or the AppImage
//!   registered), and Help's 「アプリの一覧に登録」 asks again; an AppImage moved elsewhere is registered again at its
//!   next start, without asking.
//! - An entry written under the old id (`ibisoffice.desktop` and its icons) goes when the new one is written, and an
//!   AppImage registered under the old id is registered again under the new one at its next start, without asking: one
//!   entry in the list of apps, not two.

use gpui_kit::{App, WindowOptions};

/// Draw the questions apps ask (`Window::prompt`) as ibisOffice's own
/// dialogs on Linux, which has no system dialogs for them: GPUI's stand-in
/// is narrow and does not wrap the explanation.
#[cfg(target_os = "linux")]
pub fn install_prompts(cx: &mut App) {
    cx.set_prompt_builder(prompt::build);
}

#[cfg(not(target_os = "linux"))]
pub fn install_prompts(_: &mut App) {}

#[cfg(target_os = "linux")]
mod prompt {
    use gpui_kit::component::button::{Button, ButtonVariants as _};
    use gpui_kit::component::{ActiveTheme as _, h_flex, v_flex};
    use gpui_kit::*;

    pub(super) fn build(
        _level: PromptLevel,
        message: &str,
        detail: Option<&str>,
        actions: &[PromptButton],
        handle: PromptHandle,
        window: &mut Window,
        cx: &mut App,
    ) -> RenderablePromptHandle {
        let view = cx.new(|cx| PromptDialog {
            message: message.to_string().into(),
            detail: detail.map(|d| d.to_string().into()),
            actions: actions.to_vec(),
            focus: cx.focus_handle(),
        });
        handle.with_view(view, window, cx)
    }

    struct PromptDialog {
        message: SharedString,
        detail: Option<SharedString>,
        actions: Vec<PromptButton>,
        focus: FocusHandle,
    }

    impl PromptDialog {
        /// The answer Enter gives (the first button that is not a cancel) and Escape gives (the cancel).
        fn default_answer(&self) -> Option<usize> {
            self.actions.iter().position(|a| !a.is_cancel())
        }

        fn cancel_answer(&self) -> Option<usize> {
            self.actions.iter().position(PromptButton::is_cancel)
        }
    }

    impl EventEmitter<PromptResponse> for PromptDialog {}

    impl Focusable for PromptDialog {
        fn focus_handle(&self, _: &App) -> FocusHandle {
            self.focus.clone()
        }
    }

    impl Render for PromptDialog {
        fn render(&mut self, _: &mut Window, cx: &mut Context<Self>) -> impl IntoElement {
            let theme = cx.theme().clone();
            let default = self.default_answer();
            // Buttons right-aligned, the default (primary) one first and marked, the cancel last, as the shared action bar does (K0034).
            let mut order: Vec<usize> = default.into_iter().collect();
            order.extend((0..self.actions.len()).filter(|&i| Some(i) != default));
            let buttons = order.into_iter().map(|ix| {
                let button = Button::new(("prompt-button", ix)).label(self.actions[ix].label().clone()).on_click(cx.listener(move |_, _, _, cx| {
                    cx.emit(PromptResponse(ix));
                    cx.stop_propagation();
                }));
                if Some(ix) == default { button.primary() } else { button }
            });
            let dialog = v_flex()
                .id("prompt")
                .track_focus(&self.focus)
                .on_key_down(cx.listener(|this, event: &KeyDownEvent, _, cx| {
                    let answer = match event.keystroke.key.as_str() {
                        "enter" => this.default_answer(),
                        "escape" => this.cancel_answer(),
                        _ => None,
                    };
                    if let Some(ix) = answer {
                        cx.emit(PromptResponse(ix));
                        cx.stop_propagation();
                    }
                }))
                .w(px(440.))
                .max_w(relative(0.9))
                .p_5()
                .gap_3()
                .rounded_lg()
                .border_1()
                .border_color(theme.border)
                .bg(theme.background)
                .text_color(theme.foreground)
                .shadow_lg()
                .child(div().font_weight(FontWeight::SEMIBOLD).child(self.message.clone()))
                .children(self.detail.clone().map(|detail| div().text_sm().text_color(theme.muted_foreground).child(detail)))
                .child(h_flex().mt_2().gap_2().justify_end().children(buttons));
            div()
                .size_full()
                .flex()
                .items_center()
                .justify_center()
                // No dimming of the window behind: the backdrop is off for a question like this (the dialog attribute `backdrop`).
                .child(dialog)
        }
    }
}

/// The app's id on the Linux desktop (`StartupWMClass` in its `.desktop` entry; the AppImage's entry and icons are named after it).
const APP_ID: &str = "xploresuite-office";
/// The id before XploreSuite: an entry the AppImage wrote under it is replaced by the one under [`APP_ID`].
#[cfg(target_os = "linux")]
const OLD_APP_ID: &str = "ibisoffice";

/// Give a window's options the app's id and icon (Linux).
pub(crate) fn identify(options: &mut WindowOptions) {
    if cfg!(target_os = "linux") {
        // In the Flatpak its desktop entry is named after the Flatpak's id (`FLATPAK_ID`, io.github.XploreSuite.Office), which Wayland's app id must match.
        options.app_id = Some(std::env::var("FLATPAK_ID").ok().filter(|id| !id.is_empty()).unwrap_or_else(|| APP_ID.to_string()));
        options.window_decorations = Some(gpui_kit::WindowDecorations::Client);
        #[cfg(all(target_os = "linux", feature = "export"))]
        {
            options.icon = window_icon();
        }
    }
}

/// The icon X11 shows for the windows (`_NET_WM_ICON`) when no `.desktop`
/// entry gives one: the product's mark at 48 pixels (brand/dist, made from brand/brand.json; at 256,
/// 262 KB, the property is more than one X request takes, and GPUI sets it
/// empty).
#[cfg(all(target_os = "linux", feature = "export"))]
fn window_icon() -> Option<std::sync::Arc<image::RgbaImage>> {
    static ICON: std::sync::OnceLock<Option<std::sync::Arc<image::RgbaImage>>> = std::sync::OnceLock::new();
    ICON.get_or_init(|| {
        let png = include_bytes!("../../../../brand/dist/xploresuite/favicon-48.png");
        image::load_from_memory_with_format(png, image::ImageFormat::Png)
            .map_err(|e| log::warn!("the window icon: {e}"))
            .ok()
            .map(|icon| std::sync::Arc::new(icon.to_rgba8()))
    })
    .clone()
}

/// Called once the first window is open: offer to put the AppImage in the
/// list of apps, or register it again where it has moved (see the module's docs).
#[cfg(target_os = "linux")]
pub fn start(cx: &mut App) {
    use crate::settings;

    let env = |name: &str| std::env::var_os(name).filter(|v| !v.is_empty()).map(std::path::PathBuf::from);
    let (Some(appimage), Some(appdir)) = (env("APPIMAGE"), env("APPDIR")) else { return };
    {
        let appdir = appdir.clone();
        std::thread::spawn(move || remove_old_unpacked(&appdir));
    }
    let registered = settings::get(KEY).unwrap_or_default();
    if registered == "no" {
        return;
    }
    if std::path::Path::new(&registered) == appimage {
        // Registered here under the old id: the same entry under the new one, once.
        if registered_under_old_id(&data_home()) {
            register_logged(&appimage, &appdir);
        }
        return;
    }
    if !registered.is_empty() {
        // Registered before, from another place: follow it.
        register_logged(&appimage, &appdir);
        return;
    }
    ask(cx, appimage, appdir);
}

/// Ask again whether to put the AppImage in the list of apps (Help menu), for
/// who said no at the first start: without the entry the dock (GNOME's, on
/// Wayland and X11) cannot find the app's icon. Does nothing outside an AppImage.
#[cfg(target_os = "linux")]
pub(crate) fn register_again(cx: &mut App) {
    let env = |name: &str| std::env::var_os(name).filter(|v| !v.is_empty()).map(std::path::PathBuf::from);
    if let (Some(appimage), Some(appdir)) = (env("APPIMAGE"), env("APPDIR")) {
        ask(cx, appimage, appdir);
    }
}

#[cfg(not(target_os = "linux"))]
pub(crate) fn register_again(_: &mut App) {}

/// Whether this copy runs from an AppImage (the Help menu's item is shown only then).
pub(crate) fn is_appimage() -> bool {
    cfg!(target_os = "linux") && std::env::var_os("APPIMAGE").is_some_and(|v| !v.is_empty()) && std::env::var_os("APPDIR").is_some_and(|v| !v.is_empty())
}

#[cfg(target_os = "linux")]
fn ask(cx: &mut App, appimage: std::path::PathBuf, appdir: std::path::PathBuf) {
    use crate::{i18n, settings};
    use gpui_kit::{AsyncApp, PromptButton, PromptLevel};
    cx.spawn(async move |cx: &mut AsyncApp| {
        let receiver = cx.update(|cx| {
            let window = cx.active_window().or_else(|| cx.windows().first().copied())?;
            let buttons = [PromptButton::ok(i18n::text("shell.linux-desktop.yes")), PromptButton::cancel(i18n::text("shell.linux-desktop.no"))];
            let detail = i18n::text("shell.linux-desktop.ask.detail");
            window
                .update(cx, |_, window, cx| window.prompt(PromptLevel::Info, &i18n::text("shell.linux-desktop.ask"), Some(&detail), &buttons, cx))
                .ok()
        });
        let Some(receiver) = receiver else { return };
        match receiver.await {
            Ok(0) => {
                if register_logged(&appimage, &appdir) {
                    settings::set(KEY, &appimage.to_string_lossy());
                }
            }
            Ok(_) => settings::set(KEY, "no"),
            Err(_) => {}
        }
    })
    .detach();
}

#[cfg(not(target_os = "linux"))]
pub fn start(_: &mut App) {}

/// Remove the other versions the AppImage's runtime unpacked beside
/// `appdir` (`~/.cache/ibisOffice/app/<id>/`, left by updates), and the
/// leftovers of unpacking stopped half way, except those a running program
/// is from (an older copy still open).
#[cfg(target_os = "linux")]
fn remove_old_unpacked(appdir: &std::path::Path) {
    let Some(root) = appdir.parent() else { return };
    // Only in the runtime's own folder.
    if root.file_name().is_none_or(|n| n != "app") || root.parent().and_then(|p| p.file_name()).is_none_or(|n| n != "ibisOffice") {
        return;
    }
    let Ok(entries) = std::fs::read_dir(root) else { return };
    let in_use: Vec<std::path::PathBuf> = std::fs::read_dir("/proc")
        .into_iter()
        .flatten()
        .flatten()
        .filter_map(|p| std::fs::read_link(p.path().join("exe")).ok())
        .collect();
    for entry in entries.flatten() {
        let path = entry.path();
        if path == appdir || in_use.iter().any(|exe| exe.starts_with(&path)) {
            continue;
        }
        match std::fs::remove_dir_all(&path) {
            Ok(()) => log::info!("removed the old unpacked version {}", path.display()),
            Err(err) => log::warn!("{}: {err}", path.display()),
        }
    }
}

/// The settings' key of the answer (`no`, or the AppImage registered).
#[cfg(target_os = "linux")]
const KEY: &str = "app.linux-desktop";

#[cfg(target_os = "linux")]
fn register_logged(appimage: &std::path::Path, appdir: &std::path::Path) -> bool {
    match register(appimage, appdir, &data_home()) {
        Ok(()) => true,
        Err(err) => {
            log::warn!("registering XploreSuite Office on the desktop: {err}");
            false
        }
    }
}

/// `$XDG_DATA_HOME` (`~/.local/share`).
#[cfg(target_os = "linux")]
fn data_home() -> std::path::PathBuf {
    let env = |name: &str| std::env::var_os(name).filter(|v| !v.is_empty()).map(std::path::PathBuf::from);
    env("XDG_DATA_HOME").or_else(|| env("HOME").map(|h| h.join(".local/share"))).unwrap_or_default()
}

/// The sizes of the icons in the AppImage (`usr/share/icons/hicolor/<n>x<n>/apps/xploresuite-office.png`).
#[cfg(target_os = "linux")]
const ICON_SIZES: &[u32] = &[16, 24, 32, 48, 256];

/// Write the AppImage's `.desktop` entry, starting `appimage`, and its
/// icons from `appdir` under `data` (`~/.local/share`).
#[cfg(target_os = "linux")]
fn register(appimage: &std::path::Path, appdir: &std::path::Path, data: &std::path::Path) -> Result<(), String> {
    let err = |path: &std::path::Path, e: std::io::Error| format!("{}: {e}", path.display());
    let template_path = appdir.join(format!("{APP_ID}.desktop"));
    let template = std::fs::read_to_string(&template_path).map_err(|e| err(&template_path, e))?;
    let entry = desktop_entry(&template, appimage);
    for size in ICON_SIZES {
        let rel = format!("icons/hicolor/{size}x{size}/apps/{APP_ID}.png");
        let to = data.join(&rel);
        if let Some(dir) = to.parent() {
            std::fs::create_dir_all(dir).map_err(|e| err(dir, e))?;
        }
        std::fs::copy(appdir.join("usr/share").join(&rel), &to).map_err(|e| err(&to, e))?;
    }
    let apps = data.join("applications");
    std::fs::create_dir_all(&apps).map_err(|e| err(&apps, e))?;
    let path = apps.join(format!("{APP_ID}.desktop"));
    let partial = apps.join(format!(".{APP_ID}.desktop.partial"));
    std::fs::write(&partial, entry).map_err(|e| err(&partial, e))?;
    std::fs::rename(&partial, &path).map_err(|e| err(&path, e))?;
    remove_old_entry(data);
    // The cache of which apps open which types, where the desktop keeps one
    // (not all have the tool; the entry works without it).
    if crate::external::may_launch(|| format!("update-desktop-database {}", apps.display())) {
        let _ = std::process::Command::new("update-desktop-database").arg(&apps).status();
    }
    Ok(())
}

/// Whether `data` (`~/.local/share`) has the entry the AppImage wrote under the old id.
#[cfg(target_os = "linux")]
fn registered_under_old_id(data: &std::path::Path) -> bool {
    old_entry(data).is_some()
}

/// The entry under the old id in `data`, if the AppImage wrote it (its window class is the old id; a hand-made one is left).
#[cfg(target_os = "linux")]
fn old_entry(data: &std::path::Path) -> Option<std::path::PathBuf> {
    let path = data.join("applications").join(format!("{OLD_APP_ID}.desktop"));
    let text = std::fs::read_to_string(&path).ok()?;
    text.lines().any(|l| l == format!("StartupWMClass={OLD_APP_ID}")).then_some(path)
}

/// Remove the entry and the icons the AppImage wrote under the old id (after the new ones are written).
#[cfg(target_os = "linux")]
fn remove_old_entry(data: &std::path::Path) {
    let Some(entry) = old_entry(data) else { return };
    match std::fs::remove_file(&entry) {
        Ok(()) => log::info!("removed the old entry {}", entry.display()),
        Err(err) => {
            log::warn!("{}: {err}", entry.display());
            return;
        }
    }
    for size in ICON_SIZES {
        let icon = data.join(format!("icons/hicolor/{size}x{size}/apps/{OLD_APP_ID}.png"));
        if let Err(err) = std::fs::remove_file(&icon)
            && err.kind() != std::io::ErrorKind::NotFound
        {
            log::warn!("{}: {err}", icon.display());
        }
    }
}

/// The `.desktop` entry `template` with its command (`Exec`) starting `appimage`.
#[cfg(target_os = "linux")]
fn desktop_entry(template: &str, appimage: &std::path::Path) -> String {
    let mut out = String::new();
    for line in template.lines() {
        if line.starts_with("Exec=") {
            out.push_str(&format!("Exec={} %F", exec_argument(&appimage.to_string_lossy())));
        } else {
            out.push_str(line);
        }
        out.push('\n');
    }
    out
}

/// A path as an argument of a `.desktop` entry's `Exec`: quoted, with `"`
/// `` ` `` `$` `\` escaped by a backslash, then the value's own escapes
/// (`\` doubled) and `%` doubled (the Desktop Entry Specification).
#[cfg(target_os = "linux")]
fn exec_argument(path: &str) -> String {
    let mut quoted = String::from("\"");
    for c in path.chars() {
        if matches!(c, '"' | '`' | '$' | '\\') {
            quoted.push('\\');
        }
        quoted.push(c);
    }
    quoted.push('"');
    quoted.replace('\\', "\\\\").replace('%', "%%")
}

#[cfg(all(test, target_os = "linux"))]
mod tests {
    use super::*;

    #[test]
    fn the_command_is_the_appimage_quoted() {
        assert_eq!(exec_argument("/home/a/xploresuite-office.AppImage"), "\"/home/a/xploresuite-office.AppImage\"");
        assert_eq!(exec_argument("/home/a b/x$y%z\"q"), "\"/home/a b/x\\\\$y%%z\\\\\"q\"");
    }

    /// An AppDir as the AppImage has it (its entry and icons named after [`APP_ID`]) and an empty `~/.local/share`, under a folder of the test's own.
    fn appdir_and_data(test: &str) -> (std::path::PathBuf, std::path::PathBuf, std::path::PathBuf) {
        let root = std::env::temp_dir().join(format!("xs-linux-desktop-{test}-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&root);
        let appdir = root.join("AppDir");
        std::fs::create_dir_all(&appdir).unwrap();
        std::fs::write(appdir.join(format!("{APP_ID}.desktop")), include_str!("../../ibis-office-app/linux/ibisoffice.desktop")).unwrap();
        for size in ICON_SIZES {
            let dir = appdir.join(format!("usr/share/icons/hicolor/{size}x{size}/apps"));
            std::fs::create_dir_all(&dir).unwrap();
            std::fs::write(dir.join(format!("{APP_ID}.png")), b"png").unwrap();
        }
        let data = root.join("share");
        (root, appdir, data)
    }

    #[test]
    fn registering_writes_the_entry_and_the_icons() {
        let (root, appdir, data) = appdir_and_data("write");
        register(std::path::Path::new("/opt/apps/xploresuite-office.AppImage"), &appdir, &data).unwrap();
        let entry = std::fs::read_to_string(data.join("applications/xploresuite-office.desktop")).unwrap();
        assert!(entry.contains("\nName=XploreSuite Office\n"));
        assert!(entry.contains("\nExec=\"/opt/apps/xploresuite-office.AppImage\" %F\n"));
        assert!(entry.contains("\nIcon=xploresuite-office\n"));
        assert!(entry.contains("\nStartupWMClass=xploresuite-office\n"));
        assert!(entry.contains("application/vnd.openxmlformats-officedocument.wordprocessingml.document;"));
        assert!(data.join("icons/hicolor/256x256/apps/xploresuite-office.png").exists());
        assert!(!registered_under_old_id(&data));
        let _ = std::fs::remove_dir_all(&root);
    }

    #[test]
    fn the_entry_under_the_old_id_is_replaced_not_doubled() {
        let (root, appdir, data) = appdir_and_data("migrate");
        // What an earlier version wrote: its entry and icons under the old id.
        let apps = data.join("applications");
        std::fs::create_dir_all(&apps).unwrap();
        std::fs::write(apps.join("ibisoffice.desktop"), "[Desktop Entry]\nName=ibisOffice\nExec=\"/opt/apps/old.AppImage\" %F\nStartupWMClass=ibisoffice\n").unwrap();
        for size in ICON_SIZES {
            let dir = data.join(format!("icons/hicolor/{size}x{size}/apps"));
            std::fs::create_dir_all(&dir).unwrap();
            std::fs::write(dir.join("ibisoffice.png"), b"old").unwrap();
        }
        // Someone else's entry of the same name (not the AppImage's): left as it is.
        let other_data = root.join("other");
        std::fs::create_dir_all(other_data.join("applications")).unwrap();
        std::fs::write(other_data.join("applications/ibisoffice.desktop"), "[Desktop Entry]\nName=ibisOffice\nExec=ibisOffice %F\n").unwrap();
        assert!(!registered_under_old_id(&other_data));

        assert!(registered_under_old_id(&data), "an entry under the old id is registered again under the new one");
        register(std::path::Path::new("/opt/apps/xploresuite-office.AppImage"), &appdir, &data).unwrap();
        assert!(apps.join("xploresuite-office.desktop").exists());
        assert!(!apps.join("ibisoffice.desktop").exists(), "one entry in the list of apps, not two");
        for size in ICON_SIZES {
            assert!(!data.join(format!("icons/hicolor/{size}x{size}/apps/ibisoffice.png")).exists());
            assert!(data.join(format!("icons/hicolor/{size}x{size}/apps/xploresuite-office.png")).exists());
        }
        assert!(!registered_under_old_id(&data));
        let _ = std::fs::remove_dir_all(&root);
    }
}
