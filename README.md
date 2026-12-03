# XploreSuite

XploreSuite is a self-hosted office and mail suite for small businesses, being built from the
Stalwart mail and collaboration server (mail, calendar, contacts, files, sign-in), the Bulwark
webmail client, and the ibisOffice document editor (Word, Excel and PowerPoint files, rendered
with WebAssembly and WebGPU in the browser). It contains no proprietary code.

## Status

Work in progress; a development stack only, not production-ready.

- One codebase and one build: `./build.sh` builds the web app, the office editor
  (WebAssembly) and the server, and embeds the web bundles in the one binary
  `bin/xploresuite`; the server registers its own UI on start (nothing to install by hand).
- Server: Stalwart 1.2.2 without its enterprise code; office engine: ibisOffice 0.8.10;
  web app: Bulwark 1.22.1 with the Stalwart WebUI admin console being merged into it.
- One theme system across the web app, the admin console and the editor, driven by
  `brand/brand.json`.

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
./build.sh                  # web app (with the admin/account console) + office WASM + server -> bin/xploresuite
tests/run-all.sh            # every test suite and gate (tests/README.md)
scripts/dev-run.sh start a  # local dev stack on 127.0.0.1:8080
```

## License

XploreSuite is licensed under the GNU Affero General Public License v3.0 (AGPL-3.0); see
[LICENSE](LICENSE). The upstream projects keep their own licenses, listed in UPSTREAM.md.
