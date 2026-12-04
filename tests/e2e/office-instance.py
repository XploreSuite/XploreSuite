#!/usr/bin/env python3
# SPDX-License-Identifier: AGPL-3.0-only
"""A throwaway XploreSuite instance for the office timing test (tests/e2e/office-timing.cjs).

    python3 -I tests/e2e/office-instance.py --port-base 18482 --run-dir <dir>

Provisions the server binary (XS_TEST_BIN, default bin/xploresuite) exactly as the protocol e2e
does (tests/e2e/e2e.py: bootstrap, 127.0.0.1 high ports from --port-base, users alice and bob,
the web app's OAuth client) into <dir>, a fresh folder (data, logs, credentials.env mode 600),
then keeps it running until SIGTERM/SIGINT. An existing <dir> with a config.json is started
again as it is (no new provisioning). Prints "READY <base url> <credentials file>" once the web
app answers. All listeners bind 127.0.0.1; outbound HTTP and DNS go to the 127.0.0.1 sink.
"""
import argparse
import os
import signal
import sys
import time
import urllib.request

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import e2e  # noqa: E402


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--port-base", type=int, default=18482)
    ap.add_argument("--run-dir", required=True)
    args = ap.parse_args()
    os.environ["XS_E2E_PORT_BASE"] = str(args.port_base)
    cfg = e2e.Config()
    cfg.run_dir = os.path.abspath(args.run_dir)
    cfg.data_dir = os.path.join(cfg.run_dir, "data") + "/"
    cfg.log_dir = os.path.join(cfg.run_dir, "logs") + "/"
    cfg.tmp_dir = os.path.join(cfg.run_dir, "tmp") + "/"
    cfg.config_file = os.path.join(cfg.run_dir, "config.json")
    cfg.server_out = os.path.join(cfg.run_dir, "server.out")
    cfg.creds_file = os.path.join(cfg.run_dir, "credentials.env")
    if not os.access(cfg.bin, os.X_OK):
        print("SKIP: no server binary at %s (set XS_TEST_BIN)" % cfg.bin, flush=True)
        return 2
    busy = [n + ":" + str(p) for n, p in cfg.ports.items() if not e2e.port_free(p)]
    if busy:
        print("FAIL: ports in use on 127.0.0.1: %s" % ", ".join(busy), flush=True)
        return 1
    for d in (cfg.run_dir, cfg.data_dir, cfg.log_dir, cfg.tmp_dir):
        os.makedirs(d, exist_ok=True)
    sink = e2e.OutboundSink(cfg.ports["proxy"])
    server = e2e.Server(cfg)
    stop = {"now": False}

    def on_signal(signum, frame):
        stop["now"] = True

    try:
        if os.path.exists(cfg.config_file) and os.path.exists(cfg.creds_file):
            server.start({}, cfg.ports["http"])
        else:
            creds = {"RECOVERY_ADMIN_PASSWORD": e2e.new_secret(), "ALICE_EMAIL": "alice@" + e2e.DOMAIN,
                     "ALICE_PASSWORD": e2e.new_secret(), "BOB_EMAIL": "bob@" + e2e.DOMAIN, "BOB_PASSWORD": e2e.new_secret()}
            e2e.write_creds(cfg, creds)
            e2e.provision(cfg, server, creds)
        deadline = time.time() + 120
        while True:
            try:
                with urllib.request.urlopen(cfg.base_url + "/webmail/", timeout=5) as r:
                    if r.status == 200:
                        break
            except Exception:
                pass
            if time.time() > deadline:
                print("FAIL: the web app did not answer at %s/webmail/" % cfg.base_url, flush=True)
                return 1
            time.sleep(0.5)
        signal.signal(signal.SIGTERM, on_signal)
        signal.signal(signal.SIGINT, on_signal)
        print("READY %s %s" % (cfg.base_url, cfg.creds_file), flush=True)
        while not stop["now"]:
            if server.proc is None or server.proc.poll() is not None:
                print("FAIL: the server exited, see %s" % cfg.server_out, flush=True)
                return 1
            time.sleep(0.5)
        return 0
    finally:
        server.stop()
        sink.close()


if __name__ == "__main__":
    sys.exit(main())
