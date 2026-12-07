#!/bin/bash
# Office new-file timing passes, one per server binary, back to back:
#   tools/perf/office-timing-pass.sh <label>=<server binary> [<label>=<server binary> ...]
# Each pass:
#   1. waits while XS_PERF_HOLD_CMD succeeds (other jobs that must not overlap; no limit), then until the 1-minute
#      load is under XS_PERF_LOAD_MAX (at most XS_PERF_LOAD_WAIT_MIN minutes, then it runs marked "contended");
#   2. runs tests/e2e/office-timing.cjs on the binary with a fresh data dir (a new account, so byte counts compare
#      across passes), sampling every 15 s the load and whether anything else runs: XS_PERF_HOLD_CMD succeeding,
#      or a headless browser that is not this run's. Status: "clean" (peak under XS_PERF_LOAD_MAX), "self-loaded"
#      (peak at or over it with nothing else running: the test's own browser and server did it), or "contended"
#      (over it with something else running, or started over it after the wait);
#   3. runs the e2e check office_bundle_hashed_precompressed on the same binary.
# Output: one folder per pass, $XS_PERF_OUT/timing-<label>-<UTC stamp>/ (instance data, screenshots, results JSON,
# pass.txt with the test output, the load samples and the result), and a run summary
# $XS_PERF_OUT/timing-<UTC stamp>.txt that ends with "timing done fail=<0|1>". Old folders are never removed.
# Exits 1 if any step of any pass failed (or a label is malformed), 0 otherwise. Linux (reads /proc/loadavg).
#
# Env (all optional):
#   XS_PERF_OUT            output root (default: <repo>/build/perf)
#   XS_PERF_QUEUE          command prefix that runs a test step through a job queue, e.g. "my-queue test" (default: none)
#   XS_PERF_HOLD_CMD       shell command; while it exits 0 a pass waits (default: none)
#   XS_PERF_LOAD_MAX       load threshold (default: 4)
#   XS_PERF_LOAD_WAIT_MIN  longest wait for the load, in minutes (default: 30)
#   XS_PERF_PORT           first of 10 local ports for the test instance (default: 18482)
#   XS_PLAYWRIGHT          Playwright package folder, passed to the test (default: the test's own lookup)
set -u
ROOT=$(cd "$(dirname "$0")/../.." && pwd)
OUT=${XS_PERF_OUT:-$ROOT/build/perf}
LOAD_MAX=${XS_PERF_LOAD_MAX:-4}; LOAD_WAIT=${XS_PERF_LOAD_WAIT_MIN:-30}; PORT=${XS_PERF_PORT:-18482}
QUEUE=${XS_PERF_QUEUE:-}; HOLD=${XS_PERF_HOLD_CMD:-}
[ $# -ge 1 ] || { echo "usage: $0 <label>=<server binary> [...]" >&2; exit 2; }
STAMP=$(date -u +%Y%m%dT%H%M%SZ)
mkdir -p "$OUT"; RUN=$OUT/timing-$STAMP.txt
say() { echo "=== $* $(date -u +%FT%TZ)" | tee -a "$RUN"; }
load1() { cut -d" " -f1 /proc/loadavg; }
over() { awk -v l="$(load1)" -v m="$LOAD_MAX" 'BEGIN { exit !(l >= m) }'; }
held() { [ -n "$HOLD" ] && bash -c "$HOLD" >/dev/null 2>&1; }
# Headless browsers outside this script's process tree (another job's), as "pid,pid".
foreign_browsers() {
  local out="" p q
  for p in $(pgrep -f 'chrom(e|ium).*--headless|headless_shell'); do
    q=$p; while [ "$q" -gt 1 ] && [ "$q" != $$ ]; do q=$(awk '{print $4}' /proc/$q/stat 2>/dev/null || echo 1); done
    [ "$q" = $$ ] || out="${out:+$out,}$p"
  done
  echo "$out"
}

pass() {  # $1 label, $2 binary; returns non-zero if any step failed
  local label=$1 bin=$2 dir=$OUT/timing-$1-$STAMP contended="" i=0 rc drc peak sampler watcher
  mkdir -p "$dir"; local T=$dir/pass.txt
  [ -x "$bin" ] || { say "pass $label: no executable binary at $bin"; return 1; }
  while held; do sleep 60; done
  while over && [ $i -lt "$LOAD_WAIT" ]; do
    [ $i = 0 ] && say "pass $label: load $(load1) >= $LOAD_MAX, waiting (at most $LOAD_WAIT min)"
    sleep 60; i=$((i+1)); while held; do sleep 60; done
  done
  over && contended="started at load $(load1)"
  if command -v ss >/dev/null && ss -ltn | grep -qE ":$PORT "; then say "pass $label: port $PORT is in use, not run"; return 1; fi
  say "pass $label start: binary $bin sha256 $(sha256sum "$bin" | cut -c1-64), data dir $dir, load $(cut -d' ' -f1-3 /proc/loadavg)"
  ( while :; do load1; sleep 15; done ) > "$dir/load.txt" & sampler=$!
  ( while :; do f=$(foreign_browsers); held && echo "$(date -u +%T) hold command succeeded"; [ -n "$f" ] && echo "$(date -u +%T) other headless browser(s) $f"; sleep 15; done ) > "$dir/others.txt" & watcher=$!
  $QUEUE env XS_TEST_BIN="$bin" ${XS_PLAYWRIGHT:+XS_PLAYWRIGHT="$XS_PLAYWRIGHT"} XS_OFFICE_TIMING_DIR="$dir" \
    XS_OFFICE_TIMING_PORT="$PORT" node "$ROOT/tests/e2e/office-timing.cjs" >> "$T" 2>&1
  rc=$?
  kill $sampler $watcher
  peak=$(sort -g "$dir/load.txt" | tail -1)
  local others; others=$(wc -l < "$dir/others.txt" | tr -d ' ')
  local self=""
  if awk -v l="$peak" -v m="$LOAD_MAX" 'BEGIN { exit !(l >= m) }'; then
    if [ "$others" != 0 ]; then contended="${contended:+$contended; }peak load $peak with other work seen $others time(s), see others.txt"
    else self="peak load $peak, nothing else running"; fi
  fi
  echo "load during the pass: peak $peak (every 15 s: $(tr '\n' ' ' < "$dir/load.txt")); other work seen: $others sample(s)" >> "$T"
  $QUEUE env XS_E2E_PORT_BASE="$PORT" XS_TEST_BIN="$bin" python3 -I "$ROOT/tests/e2e/e2e.py" office_bundle_hashed_precompressed >> "$T" 2>&1
  drc=$?
  local status="clean (load under $LOAD_MAX)"
  [ -n "$self" ] && status="self-loaded ($self)"
  [ -n "$contended" ] && status="CONTENDED ($contended)"
  say "pass $label end: timing rc=$rc, delivery rc=$drc, $status; $(grep -E '^office-timing: ' "$T" | tail -1)"
  [ $rc = 0 ] && [ $drc = 0 ]
}

fail=0
say "start: $# pass(es), output $OUT"
for spec in "$@"; do
  case "$spec" in
    *=*) pass "${spec%%=*}" "${spec#*=}" || fail=1 ;;
    *) say "not <label>=<binary>: $spec"; fail=1 ;;
  esac
done
say "timing done fail=$fail"
exit $fail
