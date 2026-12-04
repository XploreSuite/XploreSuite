#!/bin/sh
# SPDX-License-Identifier: AGPL-3.0-only
# Build the XploreSuite server (server/, package and binary `xploresuite`) for one deployment profile.
#
#   tools/build-server.sh [--profile single|cluster] [--fast] [--target-dir DIR] [--print-features] [-- cargo args]
#
#   --fast   Cargo profile "fast" (root Cargo.toml: release optimisation without cross-crate LTO,
#            16 codegen units, incremental) for tests and day-to-day builds; the binary is
#            <target-dir>/fast/xploresuite. Without it: the release profile (distribution).
#
#   single   (default) one node, everything in an embedded RocksDB data store:
#            features "rocks keep exchange" (upstream's default feature set)
#   cluster  several stateless-ish nodes sharing external stores:
#            "rocks keep exchange postgres s3 redis nats foundationdb"
#              postgres     data/directory store shared by all nodes
#              s3           blob store (MinIO or any S3 API)
#              redis        in-memory/lookup store (rate limits, sessions, locks)
#              nats         cluster coordinator (node-to-node events)
#              foundationdb Stalwart's own pure-Rust FoundationDB client (crates/fdb); needs no
#                           FDB C client library at build time
#            rocks/keep stay in so a cluster binary can also run single-node.
#
# Output: <target-dir>/release/xploresuite, with --fast <target-dir>/fast/xploresuite (default
# target dir: build/target, override with --target-dir or CARGO_TARGET_DIR). Works on macOS and Linux (POSIX sh, no GNU/BSD-only flags).
# Prints the absolute path of the binary as its last line.
set -eu

ROOT=$(cd "$(dirname "$0")/.." && pwd)
PROFILE=single
TARGET_DIR=${CARGO_TARGET_DIR:-$ROOT/build/target}
PRINT=0
CARGO_PROFILE=release
while [ $# -gt 0 ]; do
    case "$1" in
        --profile) PROFILE=${2:?--profile needs single or cluster}; shift 2 ;;
        --profile=*) PROFILE=${1#--profile=}; shift ;;
        --target-dir) TARGET_DIR=${2:?--target-dir needs a directory}; shift 2 ;;
        --target-dir=*) TARGET_DIR=${1#--target-dir=}; shift ;;
        --print-features) PRINT=1; shift ;;
        --fast) CARGO_PROFILE=fast; shift ;;
        --) shift; break ;;
        -h|--help) sed -n '3,27p' "$0"; exit 0 ;;
        *) echo "build-server: unknown argument: $1" >&2; exit 2 ;;
    esac
done

case "$PROFILE" in
    single)  FEATURES="rocks keep exchange" ;;
    cluster) FEATURES="rocks keep exchange postgres s3 redis nats foundationdb" ;;
    *) echo "build-server: unknown profile '$PROFILE' (single|cluster)" >&2; exit 2 ;;
esac
[ "$PRINT" = 1 ] && { echo "$FEATURES"; exit 0; }

case "$TARGET_DIR" in /*) ;; *) TARGET_DIR=$(pwd)/$TARGET_DIR ;; esac
echo "build-server: profile=$PROFILE cargo-profile=$CARGO_PROFILE features=\"$FEATURES\" target-dir=$TARGET_DIR" >&2
cd "$ROOT"
CARGO_TARGET_DIR="$TARGET_DIR" cargo build --profile "$CARGO_PROFILE" -p xploresuite --no-default-features \
    --features "$FEATURES" "$@" >&2
BIN="$TARGET_DIR/$CARGO_PROFILE/xploresuite"
[ -x "$BIN" ] || { echo "build-server: $BIN missing after build" >&2; exit 1; }
echo "$BIN"
