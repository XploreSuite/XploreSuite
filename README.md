# XploreSuite

XploreSuite is a self-hosted office and mail suite for small businesses, being built from the
Stalwart mail and collaboration server (mail, calendar, contacts, files, sign-in), the Bulwark
webmail client, and the ibisOffice document editor (Word, Excel and PowerPoint files, rendered
with WebAssembly and WebGPU in the browser). It contains no proprietary code.

## Status

Work in progress; a development stack only, not production-ready.

- Runs today: Stalwart 1.2.2 built without its enterprise code, serving the Bulwark webmail and
  the ibisOffice web editor as separate application bundles (`build/web/*.zip`), on a local
  dev stack.
- In progress: the admin UI is moving to our own build of Stalwart WebUI with the enterprise
  code removed (`web/admin`, embedded in the Stalwart binary) instead of upstream's
  prebuilt download.
- In progress: one XploreSuite theme across Stalwart's pages, the webmail and the editor.

## Layout

One codebase, one Cargo workspace (root `Cargo.toml`), one web app.

| Path | What it holds |
|---|---|
| `server/` | the mail and collaboration server (from Stalwart 1.2.2, enterprise code removed); binary `xploresuite` |
| `office/` | the office engine: Rust crates compiled to WebAssembly (from ibisOffice), its GPUI forks in `office/forks/` |
| `web/` | the web app: mail, calendar, contacts, files, settings (from Bulwark); `web/admin/` is the admin console (from Stalwart WebUI) |
| `data/` | bundled data: `ipdata/` (ASN/Geo), `spam-filter/` (rules), `office-resources/` (fonts) |
| `brand/` | `brand.json` (design tokens) and the generators' inputs; `tools/apply-brand.py` writes the generated files |
| `tests/` | all test suites and the licence, notice and egress gates; `tests/run-all.sh` runs them |
| `tools/`, `scripts/` | build, port and maintenance tools |
| `deploy/`, `docs/` | container image and deployment, design notes |
| `build/` | build output (git-ignored) |

Every upstream path still has a known place here: [upstream-map.toml](upstream-map.toml) maps
upstream path prefixes to ours and records the upstream tag and commit, and
`tools/port-upstream.sh` uses it to 3-way merge upstream releases and fixes. There is no
upstream git history in this repository; see [UPSTREAM.md](UPSTREAM.md).

## Building

```sh
tools/build-web.sh                         # web app + admin/account console bundle (embedded in the server)
tools/build-server.sh                      # -> build/target/release/xploresuite
tools/build-office-wasm.sh --release        # office WASM (needs `npm ci` once in office/)
tests/run-all.sh                           # every test suite and gate
```

## License

XploreSuite is licensed under the GNU Affero General Public License v3.0 (AGPL-3.0); see
[LICENSE](LICENSE). The upstream projects keep their own licenses, listed in UPSTREAM.md.
