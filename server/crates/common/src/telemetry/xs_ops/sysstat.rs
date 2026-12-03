/*
 * SPDX-FileCopyrightText: 2026 XploreSuite contributors
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

//! XploreSuite: host and process statistics for the dashboard (no extra crates:
//! libc on Unix, nothing elsewhere).

use std::{path::PathBuf, time::Instant};

/// The data directory: the folder of the configuration file (`CONFIG_PATH` or
/// `--config`/`-c`, parsed the same way as the server's own boot code).
pub fn data_dir() -> Option<PathBuf> {
    let config = std::env::var("CONFIG_PATH").ok().or_else(|| {
        let mut args = std::env::args().skip(1);
        while let Some(arg) = args.next() {
            let arg = arg.trim_start_matches('-');
            if let Some(value) = arg.strip_prefix("config=").or_else(|| arg.strip_prefix("c=")) {
                return Some(value.to_string());
            }
            if arg == "config" || arg == "c" {
                return args.next();
            }
        }
        None
    })?;
    let path = PathBuf::from(config);
    let dir = path.parent().map(PathBuf::from).unwrap_or_default();
    Some(if dir.as_os_str().is_empty() {
        PathBuf::from(".")
    } else {
        dir
    })
}

#[derive(Default)]
pub struct CpuMeter {
    last: Option<(Instant, f64)>,
}

impl CpuMeter {
    /// Process CPU use since the previous call, in percent of one core.
    pub fn sample(&mut self) -> Option<f64> {
        let now = Instant::now();
        let cpu = process_cpu_seconds()?;
        let result = self.last.and_then(|(at, prev)| {
            let wall = now.duration_since(at).as_secs_f64();
            (wall > 0.0).then(|| ((cpu - prev) / wall * 100.0).max(0.0))
        });
        self.last = Some((now, cpu));
        result
    }
}

#[cfg(unix)]
fn process_cpu_seconds() -> Option<f64> {
    // SAFETY: getrusage writes into the zeroed struct we pass.
    let mut usage: libc::rusage = unsafe { std::mem::zeroed() };
    if unsafe { libc::getrusage(libc::RUSAGE_SELF, &mut usage) } != 0 {
        return None;
    }
    let secs = |tv: libc::timeval| tv.tv_sec as f64 + tv.tv_usec as f64 / 1_000_000.0;
    Some(secs(usage.ru_utime) + secs(usage.ru_stime))
}

#[cfg(not(unix))]
fn process_cpu_seconds() -> Option<f64> {
    None
}

/// 1-minute load average.
#[cfg(unix)]
pub fn load1() -> Option<f64> {
    let mut avg = [0f64; 3];
    // SAFETY: getloadavg writes at most `nelem` doubles into the array.
    (unsafe { libc::getloadavg(avg.as_mut_ptr(), 3) } >= 1).then_some(avg[0])
}

#[cfg(not(unix))]
pub fn load1() -> Option<f64> {
    None
}

/// Resident memory of this process in bytes.
#[cfg(target_os = "linux")]
pub fn process_rss() -> Option<u64> {
    let statm = std::fs::read_to_string("/proc/self/statm").ok()?;
    let pages: u64 = statm.split_whitespace().nth(1)?.parse().ok()?;
    // SAFETY: sysconf has no preconditions.
    let page = unsafe { libc::sysconf(libc::_SC_PAGESIZE) };
    (page > 0).then(|| pages * page as u64)
}

#[cfg(target_os = "macos")]
pub fn process_rss() -> Option<u64> {
    // SAFETY: proc_pidinfo fills at most `size` bytes of the zeroed struct.
    let mut info: libc::proc_taskinfo = unsafe { std::mem::zeroed() };
    let size = std::mem::size_of::<libc::proc_taskinfo>() as libc::c_int;
    let n = unsafe {
        libc::proc_pidinfo(
            libc::getpid(),
            libc::PROC_PIDTASKINFO,
            0,
            &mut info as *mut _ as *mut libc::c_void,
            size,
        )
    };
    (n == size).then_some(info.pti_resident_size)
}

#[cfg(not(any(target_os = "linux", target_os = "macos")))]
pub fn process_rss() -> Option<u64> {
    None
}

/// `(total, free)` bytes of the file system holding `path`.
#[cfg(unix)]
pub fn disk_space(path: &std::path::Path) -> Option<(u64, u64)> {
    use std::os::unix::ffi::OsStrExt;
    let c_path = std::ffi::CString::new(path.as_os_str().as_bytes()).ok()?;
    // SAFETY: statvfs writes into the zeroed struct; the path is NUL-terminated.
    let mut st: libc::statvfs = unsafe { std::mem::zeroed() };
    if unsafe { libc::statvfs(c_path.as_ptr(), &mut st) } != 0 {
        return None;
    }
    let frsize = if st.f_frsize > 0 { st.f_frsize as u64 } else { st.f_bsize as u64 };
    Some((st.f_blocks as u64 * frsize, st.f_bavail as u64 * frsize))
}

#[cfg(not(unix))]
pub fn disk_space(_path: &std::path::Path) -> Option<(u64, u64)> {
    None
}
