#!/bin/sh
# Start / stop the local XploreSuite dev stack (the real server binary, no mocks).
#
#   scripts/dev-run.sh start a     # instance A: set-up server (mail, webmail, office) on :8080 (XS_DEV_HTTP_PORT)
#   scripts/dev-run.sh start b     # instance B: setup wizard on :18080
#   scripts/dev-run.sh fresh b     # move instance B's data aside (quarantine/run-attic/), start the wizard again
#   scripts/dev-run.sh stop a|b
#   scripts/dev-run.sh status
#
# The server always runs from the one fixed path bin/xploresuite (./build.sh puts it there), so the
# LuLu firewall rule for that path keeps working. Data, config, logs and
# credentials live under run/ (gitignored). Every listener binds 127.0.0.1 only,
# and logs are private (mode 600). Instance A is provisioned by
# scripts/provision-dev.py; nothing here takes a password on a command line.
set -eu
umask 077

ROOT=$(cd "$(dirname "$0")/.." && pwd)
BIN="$ROOT/bin/xploresuite"
RUN="$ROOT/run"
CREDS="$RUN/credentials.env"

[ -x "$BIN" ] || { echo "missing $BIN (run ./build.sh)"; exit 1; }
# credentials are needed to start (recovery admin of a first bootstrap); stop/status work without
# them, e.g. the first `provision-dev.py --fresh` on a new machine stops an instance that never ran
if [ -f "$CREDS" ]; then
  # shellcheck disable=SC1090
  . "$CREDS"
elif [ "${1:-}" = start ] || [ "${1:-}" = fresh ]; then
  echo "missing $CREDS"; exit 1
fi

inst=${2:-a}
case "$inst" in
  a) DIR="$RUN/instance-a"; PIDF="$RUN/instance-a.pid"; LOG="$RUN/logs/instance-a.out"
     # Recovery admin is only pinned while instance A has no config yet (first
     # bootstrap); afterwards admin@xploresuite.local (ADMIN_PASSWORD) is used.
     if [ ! -f "$DIR/config.json" ] && [ -n "${RECOVERY_ADMIN_PASSWORD:-}" ]; then
       export STALWART_RECOVERY_ADMIN="$RECOVERY_ADMIN_USER:$RECOVERY_ADMIN_PASSWORD"
     else
       unset STALWART_RECOVERY_ADMIN 2>/dev/null || true
     fi
     # URLs in the JMAP session / OAuth metadata point at the plain-HTTP
     # listener, which browsers treat as a secure context on localhost.
     # XS_DEV_HTTP_PORT (default 8080): another port when this instance is reached through an
     # SSH tunnel from a machine whose own localhost:8080 is taken (scripts/provision-dev.py
     # moves the HTTP listener and registers the OAuth redirect for the same port).
     export STALWART_PUBLIC_URL="http://localhost:${XS_DEV_HTTP_PORT:-8080}"
     export STALWART_RECOVERY_MODE_PORT="${XS_DEV_HTTP_PORT:-8080}" ;;
  b) DIR="$RUN/instance-b"; PIDF="$RUN/instance-b.pid"; LOG="$RUN/logs/instance-b.out"
     # No pinned admin: the wizard prints its own temporary password to the log,
     # exactly as a real first install does.
     unset STALWART_RECOVERY_ADMIN 2>/dev/null || true
     export STALWART_RECOVERY_MODE_PORT=18080 ;;
  *) echo "instance must be a or b"; exit 1 ;;
esac
export STALWART_HOSTNAME=localhost
# Local only: the setup listener and the default listeners bind 127.0.0.1.
export STALWART_RECOVERY_MODE_BIND=127.0.0.1
export XPLORESUITE_DEFAULT_BIND=127.0.0.1
# Keep anything the server writes to "the temp dir" inside the project.
export TMPDIR="$DIR/tmp/"

running() { [ -f "$PIDF" ] && kill -0 "$(cat "$PIDF")" 2>/dev/null; }

case "${1:-}" in
  start)
    if running; then echo "instance $inst already running (pid $(cat "$PIDF"))"; exit 0; fi
    mkdir -p "$DIR" "$DIR/tmp" "$RUN/logs"
    cd "$DIR"
    touch "$LOG"; chmod 600 "$LOG"
    nohup "$BIN" --config "$DIR/config.json" >>"$LOG" 2>&1 &
    echo $! >"$PIDF"
    echo "instance $inst started (pid $!), log: $LOG" ;;
  fresh)
    if running; then kill "$(cat "$PIDF")"; echo "instance $inst stopped"; sleep 2; fi
    if [ -e "$DIR" ]; then
      ATTIC="$ROOT/quarantine/run-attic/$(date -u +%Y%m%dT%H%M%SZ)"
      mkdir -p "$ATTIC"
      mv "$DIR" "$ATTIC/instance-$inst"
      echo "moved old $DIR aside to $ATTIC/instance-$inst"
    fi
    exec "$0" start "$inst" ;;
  stop)
    if running; then kill "$(cat "$PIDF")"; echo "instance $inst stopped"; else echo "instance $inst not running"; fi ;;
  status)
    for i in a b; do
      p="$RUN/instance-$i.pid"
      if [ -f "$p" ] && kill -0 "$(cat "$p")" 2>/dev/null; then echo "$i: running (pid $(cat "$p"))"; else echo "$i: stopped"; fi
    done ;;
  *) echo "usage: $0 start|stop|fresh a|b  |  $0 status"; exit 1 ;;
esac
