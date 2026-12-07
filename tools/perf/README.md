# tools/perf

Performance and release-check tools for the office (Docs, Sheets, Slides) and sign-in paths. They run on Linux
against a server binary you have built (`tools/build-server.sh`), start their own throwaway instance on local ports
(127.0.0.1), and never touch the network beyond it. Output goes under `build/perf/` unless `XS_PERF_OUT` says
otherwise; nothing is ever deleted.

Common environment (all optional):

| Variable | Default | Meaning |
|---|---|---|
| `XS_PERF_OUT` | `<repo>/build/perf` | Output root |
| `XS_PERF_QUEUE` | none | Command prefix that runs a test step through a job queue, e.g. `my-queue test` |
| `XS_PERF_HOLD_CMD` | none | Shell command; while it exits 0 a run waits (other jobs that must not overlap) |
| `XS_PERF_LOAD_MAX` | `4` | A run waits for the 1-minute load to be under this; a pass that reaches it is marked contended |
| `XS_PERF_PORT` | `18482` (timing), `18600` (probe) | First of 10 local ports for the instance |
| `XS_PLAYWRIGHT` | the test's own lookup (timing); required (probe) | Playwright package folder |

## office-timing-pass.sh

Times "New → Document / Spreadsheet / Presentation" until the editor takes a key, cold and warm, at 170 ms
latency, for one or more server binaries back to back (`tests/e2e/office-timing.cjs`), then runs the e2e check
`office_bundle_hashed_precompressed` on each.

```
tools/perf/office-timing-pass.sh new=bin/xploresuite base=/path/to/older/xploresuite
```

- Each pass waits for `XS_PERF_HOLD_CMD` to fail, then for the load (at most `XS_PERF_LOAD_WAIT_MIN`, default 30
  minutes; after that it runs and is marked contended). The load is sampled every 15 s during the pass.
- Each pass gets a fresh data dir, so the test account starts empty and byte counts compare across passes.
- Status per pass: `clean` (load stayed under `XS_PERF_LOAD_MAX`), `self-loaded` (it went over, but nothing else
  ran: no `XS_PERF_HOLD_CMD` success and no other headless browser; the test's own browser and server did it), or
  `CONTENDED` (it went over with other work running, or started over it after the wait).
- Output: `build/perf/timing-<label>-<stamp>/` per pass (`pass.txt` with the step table and per-step detail,
  `load.txt`, `others.txt` (other jobs or browsers seen while it ran), screenshots, instance data) and `build/perf/timing-<stamp>.txt`, the run summary, ending in
  `timing done fail=<0|1>`.
- Exit 1 if any pass's timing or delivery step failed.

## signin-probe.cjs and signin-probe-run.sh

Looks for sign-in bounces: fresh browser contexts sign in, load Files in full and stay 15 s, some under a bounded
CPU load. Logs navigations and who caused them, the session records' seal state (never their values), IndexedDB,
WebCrypto and lock timings, and how late a 1 s heartbeat fires.

```
tools/perf/signin-probe-run.sh <label> <binary> [contexts=5] [first-2|odd|all|none] [busy loops=4]
```

- The driver waits for a quiet window (no `XS_PERF_HOLD_CMD`, no other headless browser, load under
  `XS_PERF_LOAD_MAX`) for at most `XS_PERF_QUIET_WAIT_MIN` (default 120) minutes, else skips with exit 3.
  `XS_PERF_GO_FILE`, if set, is a file it waits for before that.
- Output: `build/perf/probe-<label>-<stamp>/` with `probe.txt` (one line per event, an `END` line per context and
  a `SUMMARY` line), `summary.json`, and a trace and screenshot for each context that did not end in Files. A trace
  holds the throwaway instance's credentials: keep it on the machine that ran the probe.
- `signin-probe.cjs` can run alone (env `XS_TEST_BIN`, `XS_PLAYWRIGHT`, `PROBE_DIR`, `PROBE_PORT`, `PROBE_N`,
  `PROBE_LOAD`, `PROBE_LOOPS`; or `PROBE_BASE` and `PROBE_CREDS` for an instance already running).

## embedded-zips.py

The web and office bundles embedded in a server binary.

```
python3 -I tools/perf/embedded-zips.py list bin/xploresuite [marker ...]
python3 -I tools/perf/embedded-zips.py diff a/xploresuite b/xploresuite [--index N]
```

- `list`: per zip its offset, size, sha256, member count, the sha256 of each wasm member and which of the
  given text markers it holds (for example `xs-session-save-notice` to confirm a web change is in the build).
- `diff`: the members that differ between the office zips (the one holding a wasm member) of two binaries, or the
  N-th zip of each with `--index N`.
