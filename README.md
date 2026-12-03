# XploreSuite

XploreSuite is a self-hosted office and mail suite for small businesses, being built from the
Stalwart mail and collaboration server (mail, calendar, contacts, files, sign-in), the Bulwark
webmail client, and the ibisOffice document editor (Word, Excel and PowerPoint files, rendered
with WebAssembly and WebGPU in the browser). It contains no proprietary code.

## Status

Work in progress; a development stack only, not production-ready.

- Runs today: Stalwart 1.2.2 built without its enterprise code, serving the Bulwark webmail and
  the ibisOffice web editor as separate application bundles (`build/apps/*.zip`), on a local
  dev stack.
- In progress: the admin UI is moving to our own build of Stalwart WebUI with the enterprise
  code removed (`vendor/webui`, embedded in the Stalwart binary) instead of upstream's
  prebuilt download.
- In progress: one XploreSuite theme across Stalwart's pages, the webmail and the editor.

## Layout

| Path | What it holds |
|---|---|
| `vendor/stalwart` | Stalwart mail server: code snapshot, Stalwart Enterprise code removed |
| `vendor/webui` | Stalwart WebUI (admin and account UI): code snapshot, Stalwart Enterprise code removed |
| `vendor/ibis-office` | ibisOffice editor: code snapshot, including its `forks/gpui-*` GPUI forks as plain files |
| `vendor/bulwark` | Bulwark webmail: code snapshot |
| `crates/` | XploreSuite's own Rust crates |
| `web/` | XploreSuite web assets and bundles |
| `tests/` | integration and end-to-end tests, and the licence gate `tests/license-check.sh` |
| `docs/` | design notes |
| `scripts/` | build helper scripts |
| `tools/` | maintenance tools: `port-upstream.sh`, `strip-stalwart-enterprise.sh`, `strip-webui-enterprise.sh` |
| `build/` | build output (git-ignored) |

`vendor/` holds upstream **code only**: plain-file snapshots exported with `git archive`, with
no upstream git history, no submodules and no proprietary code. XploreSuite's git history starts
with its own first commit. Which upstream release each snapshot comes from, and how upstream
fixes are ported, is in [UPSTREAM.md](UPSTREAM.md).

## Building

```sh
export CARGO_PROFILE_RELEASE_DEBUG=0 CARGO_INCREMENTAL=0
(cd vendor/stalwart && CARGO_TARGET_DIR=../../build/target-stalwart cargo build --release -p stalwart)
scripts/build-ibis-web.sh --release        # needs `npm ci` once in vendor/ibis-office
tests/license-check.sh && tests/license-check.sh --history && tests/license-check.sh --artifacts
```

## License

XploreSuite is licensed under the GNU Affero General Public License v3.0 (AGPL-3.0); see
[LICENSE](LICENSE). The upstream projects keep their own licenses, listed in UPSTREAM.md.
