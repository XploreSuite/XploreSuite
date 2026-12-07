#!/bin/bash
# The sign-in probe (signin-probe.cjs) on a server binary, started only in a quiet window:
#   tools/perf/signin-probe-run.sh <label> <server binary> [contexts, default 5] [load: first-2 | odd | all | none,
#                                  default first-2] [busy loops per loaded context, default 4]
# Waits until XS_PERF_HOLD_CMD (if set) fails, no other headless browser runs, and the 1-minute load is under
# XS_PERF_LOAD_MAX, checking every 2 min for at most XS_PERF_QUIET_WAIT_MIN minutes; if no quiet window comes,
# it does not run and exits 3. If XS_PERF_GO_FILE is set, it first waits for that file to exist.
# Output: $XS_PERF_OUT/probe-<label>-<UTC stamp>/ (summary.json, traces and screenshots of contexts that did not end
# in Files, instance data) and probe.txt in it with the probe's output; one line per step goes to stdout.
# Exit: the probe's own status (0 when it ran to its SUMMARY), 3 when skipped. Linux (reads /proc/loadavg).
#
# Env (all optional): XS_PERF_OUT (default <repo>/build/perf), XS_PERF_QUEUE (job-queue command prefix, default
# none), XS_PERF_HOLD_CMD (default none), XS_PERF_LOAD_MAX (default 4), XS_PERF_QUIET_WAIT_MIN (default 120),
# XS_PERF_GO_FILE (default none), XS_PERF_PORT (default 18600), XS_PLAYWRIGHT (Playwright package folder; the probe
# requires it).
set -u
[ $# -ge 2 ] || { echo "usage: $0 <label> <server binary> [contexts] [load] [loops]" >&2; exit 2; }
LABEL=$1; BIN=$2; N=${3:-5}; LOAD=${4:-first-2}; LOOPS=${5:-4}
ROOT=$(cd "$(dirname "$0")/../.." && pwd)
OUT=${XS_PERF_OUT:-$ROOT/build/perf}; LOAD_MAX=${XS_PERF_LOAD_MAX:-4}; WAIT=${XS_PERF_QUIET_WAIT_MIN:-120}
QUEUE=${XS_PERF_QUEUE:-}; HOLD=${XS_PERF_HOLD_CMD:-}; GO=${XS_PERF_GO_FILE:-}
TS=$(date -u +%Y%m%dT%H%M%SZ); DIR=$OUT/probe-$LABEL-$TS
say() { echo "=== probe $LABEL: $* $(date -u +%FT%TZ)"; }
[ -x "$BIN" ] || { say "no executable binary at $BIN"; exit 2; }
say "binary sha256 $(sha256sum "$BIN" | cut -c1-64)"
if [ -n "$GO" ]; then say "waiting for $GO"; while [ ! -e "$GO" ]; do sleep 20; done; fi
quiet() {
  { [ -z "$HOLD" ] || ! bash -c "$HOLD" >/dev/null 2>&1; } \
    && ! pgrep -f 'chrom(e|ium).*--headless|headless_shell' >/dev/null \
    && awk -v l="$(cut -d' ' -f1 /proc/loadavg)" -v m="$LOAD_MAX" 'BEGIN { exit !(l < m) }'
}
ok=0; for i in $(seq 0 2 "$WAIT"); do quiet && { ok=1; break; }; sleep 120; done
[ $ok = 1 ] || { say "skipped: no quiet window in $WAIT min (load $(cut -d' ' -f1-3 /proc/loadavg))"; exit 3; }
mkdir -p "$DIR"
say "start: $N contexts, load $LOAD, $LOOPS loops; output $DIR; load $(cut -d' ' -f1-3 /proc/loadavg)"
$QUEUE env XS_TEST_BIN="$BIN" ${XS_PLAYWRIGHT:+XS_PLAYWRIGHT="$XS_PLAYWRIGHT"} PROBE_DIR="$DIR" PROBE_PORT="${XS_PERF_PORT:-18600}" \
  PROBE_N="$N" PROBE_LOAD="$LOAD" PROBE_LOOPS="$LOOPS" node "$ROOT/tools/perf/signin-probe.cjs" > "$DIR/probe.txt" 2>&1
rc=$?
say "done rc=$rc: $(grep -E 'SUMMARY|PROBE FAIL' "$DIR/probe.txt" | tail -1 | cut -c1-300)"
exit $rc
