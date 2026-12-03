XploreSuite tests.

One entry point runs everything and prints a per-section summary:

    tests/run-all.sh                  # all sections
    tests/run-all.sh --only licence,e2e
    tests/run-all.sh --skip bulwark-lite
    tests/run-all.sh --list

Logs go to `build/test-logs/<timestamp>/` (override the build root with `XS_BUILD`). Nothing is
deleted; staging copies go to fresh folders under `build/`. All test traffic is to 127.0.0.1.
CI runs the same sections: `.github/workflows/ci.yml`.

| Section | What | Needs |
|---|---|---|
| `licence` | `license-check.sh` (tree and `--history`), `tools/check-stripped-tree.py` (SEL gate on `vendor/stalwart`), `tools/remove-dead-enterprise-cfg.py --check`, `deps-license-check.py` (dependency licence policy), `tools/gen-notices.sh --check` (NOTICE / THIRD_PARTY_LICENSES up to date) | python3, cargo (metadata), filled cargo/npm caches for the notices check |
| `port-tool` | `port-tool-test.sh`: `tools/port-upstream.sh` dry run, clean apply, conflict rollback (stash + `.conflicts.diff`) on a synthetic mirror under `build/port-tool-test/` | git |
| `egress` | `egress-check.sh`, when present | |
| `ibis-rust` | ibis-office `cargo test`, per workspace crate. Crates whose unit tests embed test data that is not in ibis-office's public repository are reported as `upstream-missing-fixtures` (their integration and doc tests still run). GPU/display-only skips, if ever needed, are listed with reasons in `IBIS_SKIP` in `run-all.sh` | Rust; macOS (GPUI's Linux backend needs X11/Wayland dev packages) |
| `ibis-www` | ibis-office `www/test`: TypeScript compiled with `www/tsconfig.test.json`, run with `node --test` (headless) | node, `npm ci` in `vendor/ibis-office` |
| `bulwark-unit` | Bulwark vitest suite (jsdom) in a staged copy | node, `npm ci` (or `XS_BULWARK_NODE_MODULES`) |
| `bulwark-lite` | Bulwark `test:lite-smoke:stalwart`: builds the Stalwart Application zip (demo mode) in a pruned staged copy and drives it in headless Chromium through upstream's Stalwart emulator. Upstream designed it against the emulator; the real server is covered by `e2e` | Playwright Chromium |
| `e2e` | `e2e/run.sh`: a throwaway Stalwart from the fixed path `bin/xploresuite-test` (or `XS_TEST_BIN`) on 127.0.0.1 high ports with a fresh `run/test/<timestamp>/`; SMTP submission + delivery, IMAP, JMAP Mail, CalDAV, CardDAV, JMAP FileNode, OAuth PKCE for `bulwark-webmail`, wrong-password rejections. See `e2e/README.md` | the server binary at its fixed path (LuLu firewall approves programs by path) |

Individual scripts:

- `license-check.sh`: licence gate, fails closed (exit 1 on a finding, exit 2 if the check itself
  cannot run; an error never counts as a pass). No Stalwart Enterprise (SEL-only) code anywhere:
  in the working tree, and in every commit from the AGPL-only relabel (`STRICT_FROM`, 2026-12-03)
  on, no mention of the SEL licence identifier at all (dual expressions included) except the
  election sentence in `vendor/{stalwart,webui}/MODIFICATIONS.md`; in older commits, `<dir>` mode
  and artifacts, no SEL-only licence identifier in any form (dual AGPL expressions allowed); no SEL licence file or
  licence text, no `enterprise` Cargo feature, no SEL-only WebUI modules or their fingerprints, no
  reference to upstream's prebuilt WebUI download, no submodules. The script header lists every
  check, the allowlist (exact path + pattern, with the reason) and the known pre-existing history.

  | Command | Checks |
  |---|---|
  | `tests/license-check.sh` | working tree (tracked + untracked, non-ignored); must pass |
  | `tests/license-check.sh --history` | every commit reachable from any ref or reflog; must pass (known pre-existing history prints WARN) |
  | `tests/license-check.sh --history --ref <ref>` | only commits reachable from `<ref>` (e.g. `main`); strict, KNOWN_HISTORY not applied |
  | `tests/license-check.sh --artifacts` | build outputs and runtime data: `bin/`, `build/` (zip members, binaries, embedded zips), `run/`; must pass after a build. `quarantine/` is never scanned and must stay git-ignored |
  | `tests/license-check.sh <dir>` | one directory, e.g. a stripped upstream worktree |
  | `tests/license-check.sh --artifacts <dir>` | every file in one directory, as artifacts (no allowlist) |

  Negative tests (each must FAIL): `--artifacts quarantine/sel-webui-download`,
  `quarantine/sel-webui-download` (dir mode) and the raw upstream WebUI mirror in dir mode. The
  stripped WebUI worktree (`xploresuite-upstream/worktrees/webui-strip-v2.1.2-*`) must pass.
- `deps-license-check.py`: every Rust crate and npm package we ship must have a licence on the
  allow-list (cargo-deny style; `--self-test` checks the SPDX evaluator).
- `port-tool-test.sh`: see above.
- `e2e/`: see `e2e/README.md`.

Stalwart 1.2.2 ships no tests of its own (`cargo test` in `vendor/stalwart` runs 0 tests), which
is why `e2e/` exists.
