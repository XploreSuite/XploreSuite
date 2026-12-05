//! XploreSuite: the canvas's size in device pixels, from what the ResizeObserver reports.
//!
//! `devicePixelContentBoxSize` is exact where it is right (it snaps to the device pixels the canvas covers), but it is not always
//! right: under an emulated device scale factor (Chromium's DevTools device mode, CDP `Emulation.setDeviceMetricsOverride`, so
//! Playwright's `deviceScaleFactor`) it reports CSS pixels while `devicePixelRatio` is the emulated one. Taken as it is, the
//! window was laid out at half its size and drawn twice as big. The device box is used when it agrees with the CSS box times
//! the ratio (to within the pixel snapping); otherwise the CSS box times the ratio.

/// The canvas's physical size and its logical (CSS) size: `device` is `devicePixelContentBoxSize` if the browser reports it,
/// `css` the content rectangle's size, `dpr` the window's `devicePixelRatio`.
pub(crate) fn canvas_size(device: Option<(u32, u32)>, css: (f64, f64), dpr: f64) -> (u32, u32, f32, f32) {
    let expected = ((css.0 * dpr).round(), (css.1 * dpr).round());
    let agrees = |d: u32, e: f64| (d as f64 - e).abs() <= dpr.ceil().max(1.0);
    match device {
        Some((w, h)) if agrees(w, expected.0) && agrees(h, expected.1) => (w, h, (w as f64 / dpr) as f32, (h as f64 / dpr) as f32),
        _ => (expected.0 as u32, expected.1 as u32, css.0 as f32, css.1 as f32),
    }
}

#[cfg(test)]
mod tests {
    use super::canvas_size;

    #[test]
    fn the_device_box_when_it_is_in_device_pixels() {
        assert_eq!(canvas_size(Some((2880, 1600)), (1440.0, 800.0), 2.0), (2880, 1600, 1440.0, 800.0));
        // Snapped to the device pixels: a pixel off the CSS size times the ratio.
        assert_eq!(canvas_size(Some((1081, 721)), (720.4, 480.4), 1.5), (1081, 721, (1081.0f64 / 1.5) as f32, (721.0f64 / 1.5) as f32));
        assert_eq!(canvas_size(Some((1440, 800)), (1440.0, 800.0), 1.0), (1440, 800, 1440.0, 800.0));
    }

    /// An emulated scale factor: the device box is in CSS pixels; the window stays its CSS size (not half of it).
    #[test]
    fn css_times_the_ratio_when_the_device_box_is_in_css_pixels() {
        assert_eq!(canvas_size(Some((1440, 800)), (1440.0, 800.0), 2.0), (2880, 1600, 1440.0, 800.0));
        assert_eq!(canvas_size(Some((1440, 800)), (1440.0, 800.0), 3.0), (4320, 2400, 1440.0, 800.0));
    }

    /// No device box (Safari): the CSS box times the ratio; a canvas not shown is empty.
    #[test]
    fn css_times_the_ratio_without_a_device_box() {
        assert_eq!(canvas_size(None, (1440.0, 800.0), 2.0), (2880, 1600, 1440.0, 800.0));
        assert_eq!(canvas_size(None, (0.0, 0.0), 2.0), (0, 0, 0.0, 0.0));
        assert_eq!(canvas_size(Some((0, 0)), (0.0, 0.0), 2.0), (0, 0, 0.0, 0.0));
    }
}
