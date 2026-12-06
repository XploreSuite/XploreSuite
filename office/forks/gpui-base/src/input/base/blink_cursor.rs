use gpui::{Context, Pixels, Task, px};
use instant::Duration;

static INTERVAL: Duration = Duration::from_millis(500);
static PAUSE_DELAY: Duration = Duration::from_millis(300);

// On Windows, Linux, we should use integer to avoid blurry cursor.
#[cfg(not(target_os = "macos"))]
pub(super) const CURSOR_WIDTH: Pixels = px(2.);
#[cfg(target_os = "macos")]
pub(super) const CURSOR_WIDTH: Pixels = px(1.5);

/// To manage the Input cursor blinking.
///
/// It will start blinking with a interval of 500ms.
/// Every loop will notify the view to update the `visible`, and Input will observe this update to touch repaint.
///
/// The input painter will check if this in visible state, then it will draw the cursor.
///
/// It blinks only between [`start`](Self::start) (the input focused in an active window) and
/// [`stop`](Self::stop) (blurred, or the window no longer active): a [`pause`](Self::pause) of a
/// cursor that is not blinking (the text set from code) schedules nothing, so an input that is not
/// being typed in never asks its window for frames.
pub(crate) struct BlinkCursor {
    visible: bool,
    paused: bool,
    /// Between `start` and `stop`.
    enabled: bool,
    epoch: usize,

    _task: Task<()>,
}

impl BlinkCursor {
    pub(crate) fn new() -> Self {
        Self {
            visible: false,
            paused: false,
            enabled: false,
            epoch: 0,
            _task: Task::ready(()),
        }
    }

    /// Start the blinking
    pub(crate) fn start(&mut self, cx: &mut Context<Self>) {
        self.enabled = true;
        self.blink(self.epoch, cx);
    }

    pub(crate) fn stop(&mut self, cx: &mut Context<Self>) {
        self.enabled = false;
        self.paused = false;
        self.epoch = 0;
        self._task = Task::ready(());
        cx.notify();
    }

    fn next_epoch(&mut self) -> usize {
        self.epoch += 1;
        self.epoch
    }

    fn blink(&mut self, epoch: usize, cx: &mut Context<Self>) {
        if !self.enabled || self.paused || epoch != self.epoch {
            self.visible = true;
            return;
        }

        self.visible = !self.visible;
        cx.notify();

        // Schedule the next blink
        let epoch = self.next_epoch();
        self._task = cx.spawn(async move |this, cx| {
            cx.background_executor().timer(INTERVAL).await;
            if let Some(this) = this.upgrade() {
                this.update(cx, |this, cx| this.blink(epoch, cx));
            }
        });
    }

    pub(crate) fn visible(&self) -> bool {
        // Keep showing the cursor if paused
        self.paused || self.visible
    }

    /// Show the cursor immediately and restart the idle delay before blinking resumes.
    pub(crate) fn pause(&mut self, cx: &mut Context<Self>) {
        if !self.enabled {
            // Not blinking (the text or the cursor moved from code): shown when it starts, and no timer.
            self.visible = true;
            cx.notify();
            return;
        }
        self.paused = true;
        self.visible = true;
        cx.notify();

        // Every pause replaces the pending timer, keeping repeated input visible.
        let epoch = self.next_epoch();
        self._task = cx.spawn(async move |this, cx| {
            cx.background_executor().timer(PAUSE_DELAY).await;

            if let Some(this) = this.upgrade() {
                this.update(cx, |this, cx| {
                    this.paused = false;
                    this.blink(epoch, cx);
                });
            }
        });
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use gpui::{AppContext as _, TestAppContext};

    #[gpui::test]
    fn repeated_pauses_keep_cursor_visible_until_idle(cx: &mut TestAppContext) {
        let cursor = cx.new(|_| BlinkCursor::new());
        assert!(!cursor.read_with(cx, |cursor, _| cursor.visible()));
        cursor.update(cx, |cursor, _| cursor.enabled = true);
        for _ in 0..5 {
            cursor.update(cx, |cursor, cx| cursor.pause(cx));
            cx.run_until_parked();
            cx.executor().advance_clock(Duration::from_millis(200));
            cx.run_until_parked();
            assert!(cursor.read_with(cx, |cursor, _| cursor.visible()));
        }
        cx.executor().advance_clock(Duration::from_millis(100));
        cx.run_until_parked();
        assert!(!cursor.read_with(cx, |cursor, _| cursor.visible()));
        cx.executor().advance_clock(INTERVAL);
        cx.run_until_parked();
        assert!(cursor.read_with(cx, |cursor, _| cursor.visible()));
    }

    /// An input in a window (activated), its notifications counted from now.
    fn input_in_window(
        cx: &mut TestAppContext,
    ) -> (
        gpui::Entity<crate::input::InputState>,
        &mut gpui::VisualTestContext,
        std::rc::Rc<std::cell::Cell<usize>>,
        gpui::Subscription,
    ) {
        cx.update(crate::init);
        let mut input = None;
        let (_, cx) = cx.add_window_view(|window, cx| {
            input = Some(cx.new(|cx| crate::input::InputState::new(window, cx)));
            gpui::EmptyView
        });
        let input = input.unwrap();
        cx.update(|window, _| window.activate_window());
        cx.run_until_parked();
        let count = std::rc::Rc::new(std::cell::Cell::new(0));
        let counted = count.clone();
        let subscription = cx.update(|_, cx| cx.observe(&input, move |_, _| counted.set(counted.get() + 1)));
        (input, cx, count, subscription)
    }

    fn notifications_over_2s(cx: &mut gpui::VisualTestContext, count: &std::cell::Cell<usize>) -> usize {
        cx.run_until_parked();
        count.set(0);
        for _ in 0..20 {
            cx.executor().advance_clock(Duration::from_millis(100));
            cx.run_until_parked();
        }
        count.get()
    }

    #[gpui::test]
    fn text_set_from_code_starts_no_blink(cx: &mut TestAppContext) {
        let (input, cx, count, _s) = input_in_window(cx);
        cx.update(|window, cx| input.update(cx, |state, cx| state.set_value("12", window, cx)));
        assert_eq!(notifications_over_2s(cx, &count), 0, "an input that was never focused asks for no frames");
    }

    #[gpui::test]
    fn a_focused_input_blinks_only_while_its_window_is_active(cx: &mut TestAppContext) {
        let (input, cx, count, _s) = input_in_window(cx);
        cx.update(|window, cx| input.update(cx, |state, cx| state.focus(window, cx)));
        assert!(cx.update(|window, _| window.is_window_active()));
        assert!(notifications_over_2s(cx, &count) >= 3, "a focused input in an active window blinks");

        cx.deactivate_window();
        assert!(!cx.update(|window, _| window.is_window_active()));
        cx.update(|window, cx| input.update(cx, |state, cx| state.set_value("34", window, cx)));
        assert_eq!(notifications_over_2s(cx, &count), 0, "a focused input in an inactive window asks for no frames");

        cx.update(|window, _| window.activate_window());
        assert!(notifications_over_2s(cx, &count) >= 3, "active again, the focused input blinks again");
    }
}
