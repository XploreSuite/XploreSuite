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
| `licence` | `license-check.sh` (tree and `--history`, `--artifacts` after a build), `tools/check-stripped-tree.py` (SEL gate on `server/`), `tools/remove-dead-enterprise-cfg.py --check`, `deps-license-check.py` (dependency licence policy), `tools/gen-notices.sh --check` (NOTICE / THIRD_PARTY_LICENSES up to date), `tools/upstream-map.py check` | python3, cargo (metadata), filled cargo/npm caches for the notices check |
| `xs-unit` | our own `server/crates/xs-telemetry` (`cargo test -p xs-telemetry --offline` in the one workspace: dashboard ring buffer, aggregation, storage format, trace filters, redaction), `e2e/webpush_crypto.py` (RFC 8291 Appendix A self-test of the e2e push receiver) and the console's Dashboard/Live tracing logic (`node --test web/admin/features/xs*/__tests__/*.test.mjs`) | Rust, python3, node |
| `port-tool` | `port-tool-test.sh`: upstream-map path mapping both ways; `tools/port-upstream.sh` dry run, clean apply at mapped paths, merge-by-hand files, conflict rollback (stash + `.conflicts.diff`) on a synthetic mirror under `build/port-tool-test/` | git |
| `egress` | `egress-check.sh`: no third-party hosts in runtime code or built artifacts | a build for the artifact part |
| `design-tokens` | `check-design-tokens.py`: no hard-coded colours, font families or motion outside the component library and generated token files | python3 |
| `ui-library` | `check-ui-library.py` (+ its unit tests `test_check_ui_library.py`): every visible part of web/ and the office host page (`office/www`) renders from the one component library `web/components/ui`: no raw styled `<button>`/`<input>`/`<select>`/`<textarea>`/`<dialog>`/role=dialog\|menu\|listbox containers or third-party UI primitives outside it, no own colours, radii, shadows, type, rings or motion (Tailwind look classes, style objects, CSS), no second control implementations. Report-only per area (mail, calendar, contacts, files, office, settings, dashboard, admin, auth, setup, layout, shared); an area listed in `ui-library-strict.txt` fails on any offender. Target: 0 everywhere | python3 |
| `brand` | `brand-check.sh` (`brand_check.py`): no Stalwart/Bulwark/ibisOffice name, in any letter case, a user or their browser can see (text, storage keys, cookies, DOM names, events, globals; camelCase code identifiers excepted) in the locale catalogs (`web/locales`, every language), the built bundles (`build/web/*.zip`) and a live 127.0.0.1 session with dev instance A (live checks SKIPPED, not passed, when it is not running) | python3; a build for the bundle part; dev instance A for the live part |
| `rust` | `cargo test` of every crate of the one Cargo workspace (`server/` crates, then `office/` crates), one crate at a time with `CARGO_PROFILE_TEST_DEBUG=0 CARGO_INCREMENTAL=0 -j 4`, stopping before a crate when free disk is below `XS_MIN_FREE_GB` (reported NOT RUN, section fails). Office crates whose unit tests embed test data that is not in ibisOffice's public repository are reported as `upstream-missing-fixtures` (their integration and doc tests still run) | Rust; macOS (GPUI's Linux backend needs X11/Wayland dev packages); disk |
| `office-brand` | `ibis-branding-check.sh`: no ibisOffice name or logo outside the editor's About in the built wasm, the `www` JS and the UI text tables; saved .docx/.xlsx/.pptx name XploreSuite (one native `cargo test -p ibis-formats --lib xploresuite_`) | a WASM build for the wasm part; Rust |
| `size-budget` | `size-budget.py`: the shipped bundles (`build/web/*.zip`) against `size-budgets.json`: the office WASM raw / brotli / gzip, the office page's module graph (brotli), the web app's scripts (brotli, total and largest) and both zips. Owner report 2026-12-04: the office WASM was 97 MB, served uncompressed | a build (exit 2, SKIP, when not built) |
| `office-host` | `office/www/test`: the editor's TypeScript host, compiled with `www/tsconfig.test.json`, run with `node --test` (headless) | node, `npm ci` in `office/` |
| `web-unit` | the web app's one vitest suite (`npm run test:unit`; mail, calendar, contacts, files, settings, admin console) in a staged copy | node, `npm ci` (or `XS_WEB_NODE_MODULES`) |
| `web-e2e` | the web app's one Playwright suite (`npm run test:e2e`; headless Chromium, 127.0.0.1 only) | Playwright Chromium |
| `protocol-e2e` | `e2e/run.sh`: a throwaway server from the fixed path `bin/xploresuite` (or `XS_TEST_BIN`) on 127.0.0.1 high ports with a fresh `run/test/<timestamp>/`; SMTP submission + delivery, IMAP, JMAP Mail, CalDAV, CardDAV, JMAP FileNode, OAuth PKCE, wrong-password rejections, the embedded web bundles (and the office bundle's delivery: content-hashed names cached for good, `.br`/`.gz` copies by `Accept-Encoding` with `Vary` and per-coding ETags, `office_bundle_hashed_precompressed`), the admin dashboard and live tracing API (`ops_*`), Web Push (VAPID + RFC 8291, decrypted at a 127.0.0.1 mock push service, `webpush_*`). See `e2e/README.md` | the server binary at its fixed path (LuLu firewall approves programs by path) |
| `office-live` | `e2e/office-browser.cjs`: office documents in Files in headless Chromium against the running dev instance A on localhost:8080 (open/edit/save/reload a .docx, new spreadsheet, conflict, read-only share); SKIP when it is not up | Playwright from the web build copy; dev instance A |
| `office-perf` | `e2e/office-timing.cjs`: click New -> Document / Spreadsheet / Presentation -> editable (document loaded, header names it, a typed character lands) in headless Chromium with 170 ms simulated latency (CDP `Network.emulateNetworkConditions`), cold (fresh context, empty cache) and warm (second New in the page) per format, against its own throwaway instance (`e2e/office-instance.py`: the server binary provisioned as the protocol e2e does, 127.0.0.1:18482-18491, `XS_OFFICE_TIMING_PORT`); fails above cold 5 s / warm 2 s; prints a table with click -> row / JMAP done / editor ready / loaded / editable, requests and bytes; results in `build/office-timing/<timestamp>/`. Linux has no GPU: the editor draws with SwiftShader, which is in the numbers | Playwright (`XS_PLAYWRIGHT` or the web build copy); the server binary (`XS_TEST_BIN`) with the current web bundle embedded |
| `office-colours` | `e2e/office-colours.cjs`: a new Document / Spreadsheet / Presentation in Files, then each of the 5 themes x light/dark switched at run time (localStorage `xs-style` + the emulated OS scheme, no reload); the most common colour of the top bar (`topBg`), the document header, the editor's menu bar, toolbar and status bar (`surface`) must be the token of `brand/brand.json` within 2 per channel, and `bg` must show on the desk around the page / slide (Docs, Slides); the editor's layers come from `window.XploreSuiteOfficeLayout()`. Own throwaway instance (`e2e/office-instance.py`, 127.0.0.1:18492-18501, `XS_OFFICE_COLOURS_PORT`) or `--base/--creds`; `--screens <dir>` also saves screenshots; results in `build/office-colours/<timestamp>/` | Playwright (`XS_PLAYWRIGHT` or the web build copy); the server binary (`XS_TEST_BIN`) with the current web and office bundles embedded |

### Where the test sources live

`tests/` holds the runner, the gates and our own end-to-end suites. Unit and integration tests
that came with upstream code stay next to the code they test, where `cargo test` and vitest find
them and where upstream fixes to them still port cleanly through `upstream-map.toml`:

| Suite | Sources |
|---|---|
| Rust unit tests | in-file `#[cfg(test)]` modules and `src/tests/` folders of `server/crates/*` and `office/crates/*` |
| Rust integration tests | `office/crates/*/tests/`, `office/tools/*/tests/`; shared office fixtures in `office/test/` (their paths are written relative to each crate's manifest in ~320 places, so they are not moved) |
| Web unit tests | co-located `__tests__/` folders under `web/` (one vitest config: `web/vitest.config.ts`); the console's Dashboard/Live tracing logic as `node --test` files (`web/admin/features/xs*/__tests__/*.test.mjs`) |
| Direct Web Push in a real browser | `web/scripts/lite/smoke/xs-push.spec.ts` with its own config `playwright.xs-push.config.ts` (full Chromium channel, a built bundle zip, pushes over CDP) |
| Web end-to-end | the one Playwright config in `web/` |
| Office host | `office/www/test/` |
| Protocol end-to-end | `tests/e2e/` |
| Gates | `tests/*.sh`, `tests/*.py` |

Individual scripts:

- `license-check.sh`: licence gate, fails closed (exit 1 on a finding, exit 2 if the check itself
  cannot run; an error never counts as a pass). No Stalwart Enterprise (SEL-only) code anywhere:
  in the working tree, and in every commit from the AGPL-only relabel (`STRICT_FROM`, 2026-12-03)
  on, no mention of the SEL licence identifier at all (dual expressions included) except the
  election sentence in `server/MODIFICATIONS.md` and `web/admin/MODIFICATIONS.md`; in older commits, `<dir>` mode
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
- `check-ui-library.py`: the one-component-library gate. `python3 -I tests/check-ui-library.py`
  prints every offender as `path:line: rule: detail` (rules `raw-element`, `own-look`,
  `upstream-ui-import`) and a summary per area and rule; `--summary` prints the counts only,
  `--json FILE` writes the machine-readable backlog, `--strict AREA[,AREA]` (or the area listed in
  `tests/ui-library-strict.txt`) makes offenders in that migrated area fail (exit 1). Layout
  utilities (flex, grid, gap, padding, margin, sizes, position, overflow ...) are allowed: the
  library owns the look, screens own the layout. The script header lists every rule, the exact
  utility lists, what is skipped and why, and the chosen upstream implementations.
  `tests/ui-library-allowlist.txt` (same format as the design-tokens allowlist) is only for data
  (user-chosen colours, email content, paper output); nothing under `web/admin` may be listed and
  unused entries are reported. Add an area to `ui-library-strict.txt` in the same commit that
  migrates it.
- `deps-license-check.py`: every Rust crate and npm package we ship must have a licence on the
  allow-list (cargo-deny style; `--self-test` checks the SPDX evaluator).
- `port-tool-test.sh`: see above.
- `e2e/`: see `e2e/README.md`.

Stalwart 1.2.2 ships no tests of its own (`cargo test` in `server` runs 0 tests), which
is why `e2e/` exists.
