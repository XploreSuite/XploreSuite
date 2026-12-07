<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="brand/dist/xploresuite/lockup-dark.svg">
    <img src="brand/dist/xploresuite/lockup-light.svg" alt="XploreSuite" width="330">
  </picture>
</p>

<p align="center">A self-hosted, open-source office and mail suite for small businesses.</p>

<p align="center">
  <img alt="Status: alpha" src="https://img.shields.io/badge/status-alpha-orange">
  <img alt="Version 0.1.0-alpha.1" src="https://img.shields.io/badge/version-0.1.0--alpha.1-lightgrey">
  <img alt="Licence: AGPL-3.0-only" src="https://img.shields.io/badge/licence-AGPL--3.0--only-blue">
</p>

> **Alpha.** XploreSuite is alpha software, currently at version 0.1.0-alpha.1. Expect breaking
> changes, including changes to how data is stored, between releases. Do not use it yet for mail
> you cannot afford to lose.
>
> **Tests are incomplete and some are failing.** See [Test status](#test-status).

> [!NOTE]
> Coming soon: one XploreSuite app for Android and iOS — mail, calendar, contacts, files, docs, sheets and slides in a single app. Until then, XploreSuite works in your phone's browser and can be installed to the home screen.

XploreSuite gives a business its own mail, calendar, contacts, files, documents, spreadsheets and
presentations on a server it runs itself. One install serves one business: people sign in with
their own domain email address, and an administrator manages everything from a web console.

## Built on

XploreSuite is built on top of these open-source projects. Their code has been taken into this
repository, and we continue to develop it here as our own. The base versions and every change we
made are recorded in [UPSTREAM.md](UPSTREAM.md) and [NOTICE](NOTICE).

| Project | Base version | Licence | What it gave us |
|---|---|---|---|
| [Stalwart](https://github.com/stalwartlabs/stalwart) | v1.2.2 | AGPL-3.0-only (see below) | The mail, calendar, contacts and files server, with sign-in: the `server/` folder |
| [Bulwark Webmail](https://github.com/bulwarkmail/webmail) | 1.22.1 | AGPL-3.0-only, with an additional permission for app-store distribution | The web app for mail, calendar, contacts and files: the `web/` folder |
| [ibisOffice](https://github.com/ibisjp/ibis-office) | v0.8.10 | AGPL-3.0-only, with an attribution term under section 7(b) | The office editor engine for documents, spreadsheets and presentations: the `office/` folder |
| [Stalwart WebUI](https://github.com/stalwartlabs/webui) | v2.1.2 | AGPL-3.0-only (see below) | The admin and account console: the `web/admin/` folder |

The document editors are **Powered by ibisOffice**, and the product says so, with a link to the
ibisOffice repository, on its About screen.

Stalwart and Stalwart WebUI are offered by their authors under a choice of AGPL-3.0-only or the
Stalwart Enterprise License (SEL). XploreSuite uses them under AGPL-3.0-only only. All
enterprise-licensed code was removed before it was brought in; the details are in
[docs/stalwart-enterprise-removal.md](docs/stalwart-enterprise-removal.md) and
[docs/webui-enterprise-removal.md](docs/webui-enterprise-removal.md).

## Screenshots

<img src="docs/screenshots/mail.png" alt="XploreSuite Mail" width="100%">

<table>
  <tr>
    <td width="50%" align="center"><img src="docs/screenshots/calendar.png" alt="Calendar" width="100%"><br><sub>Calendar</sub></td>
    <td width="50%" align="center"><img src="docs/screenshots/files.png" alt="Files" width="100%"><br><sub>Files with sharing</sub></td>
  </tr>
  <tr>
    <td width="50%" align="center"><img src="docs/screenshots/sheets.png" alt="Sheets" width="100%"><br><sub>Sheets: Excel spreadsheets</sub></td>
    <td width="50%" align="center"><img src="docs/screenshots/slides.png" alt="Slides" width="100%"><br><sub>Slides: PowerPoint presentations</sub></td>
  </tr>
  <tr>
    <td width="50%" align="center"><img src="docs/screenshots/mail-dark.png" alt="Mail in dark mode" width="100%"><br><sub>Mail in dark mode</sub></td>
    <td width="50%" align="center"><img src="docs/screenshots/admin.png" alt="Admin console" width="100%"><br><sub>Admin console</sub></td>
  </tr>
</table>

<img src="docs/screenshots/themes.png" alt="The five themes" width="100%">
<p align="center"><sub>Five themes, each with light and dark</sub></p>

## Status

- Alpha (0.1.0-alpha.1). Stored data formats may still change; don't use it for mail you can't
  afford to lose.
- There is a ready-built binary for Linux x86_64 with glibc 2.39 or newer (Ubuntu 24.04 or newer);
  see [Install the binary](#install-the-binary). On other systems, build it from source. There are
  no install packages or container images yet.
- The container files in [deploy/](deploy) are a reviewed draft that has not been run yet; see
  [docs/deployment.md](docs/deployment.md) for what has and has not been tested.
- Not production-ready.

## What's included

| App | What it does |
|---|---|
| Mail | Web mail on your own domain. The server speaks SMTP, IMAP, POP3, JMAP and ManageSieve, so desktop and phone mail apps work too. Includes a spam filter. |
| Calendar | Calendars and invitations in the browser, and over CalDAV and JMAP for other apps. |
| Contacts | Address books in the browser, and over CardDAV and JMAP. |
| Files | File storage in the browser (and over WebDAV), with sharing between people in the business. |
| Docs, Sheets, Slides | Editors for Word, Excel and PowerPoint files (.docx, .xlsx, .pptx) that run in the browser, opened from Files. |
| Account | Each person's own account page, for their sign-in and security settings. |
| Admin | The administrator's console: domains, accounts, mail settings, security, a dashboard and live tracing. |

The web app, the admin console and the document editors share one look: five themes, each in
light and dark, with Calm Indigo as the default. They are all defined in
[brand/brand.json](brand/brand.json).

## Why XploreSuite

- **Self-hosted.** It runs on your server. Your mail, calendars, contacts and files stay there.
- **No outside calls by default.** A fresh install contacts no third-party service except what a
  mail server needs to work (see [Privacy and outbound connections](#privacy-and-outbound-connections)).
- **One program.** The server, the web app, the admin console and the document editors are built
  into a single `xploresuite` binary. Nothing else has to be installed or registered by hand.
- **Free software.** XploreSuite is licensed under the GNU Affero General Public License v3.0
  only. If you run a modified version for others, you must offer them its source.

## Install the binary

For Linux x86_64 with glibc 2.39 or newer (Ubuntu 24.04 or newer). Debian 12, Ubuntu 22.04 and
RHEL 9 are not supported by this binary; build from source there.

1. Download `xploresuite-0.1.0-alpha.1-linux-x86_64.tar.gz` and `SHA256SUMS` from the release.
2. Check the download: `sha256sum -c --ignore-missing SHA256SUMS` must print `OK`.
3. Unpack it: `tar -xzf xploresuite-0.1.0-alpha.1-linux-x86_64.tar.gz`
4. Check that it runs: `./xploresuite-0.1.0-alpha.1-linux-x86_64/xploresuite --version`
5. Start it as described in [First start](#first-start).

## Requirements

Building XploreSuite is heavy. It compiles a large Rust server, a Rust editor engine to
WebAssembly and a Next.js web app. We recommend a machine with at least 6 CPU cores and 16 GB of
memory, and the build stops when less than 10 GB of disk is free (`XS_MIN_FREE_GB` changes that
limit).

Tools, as used by [CI](.github/workflows/ci.yml):

- Linux or macOS
- Rust stable, plus the nightly toolchain `nightly-2026-09-17` with the `wasm32-unknown-unknown`
  target (for the editor engine)
- `wasm-bindgen-cli` at the version of `wasm-bindgen` that `Cargo.lock` names, and binaryen
  (its `wasm-opt` tool) for release builds of the editor
- Node.js 26 and npm
- Python 3
- A C toolchain with clang and libclang (`build-essential clang libclang-dev` on Debian or Ubuntu)
- `zip`, and `rsvg-convert` from the package `librsvg2-bin`

## Build from source

```sh
git clone https://github.com/XploreSuite/XploreSuite.git
cd XploreSuite
./build.sh
```

`./build.sh` builds the theme files, the web app, the document editor and the server, and writes
the result to `bin/xploresuite` with versioned copies in `build/dist/` as well. Each step writes a
log in `build/logs/` and the build prints the time of each step at the end. Useful options:

| Option | Effect |
|---|---|
| `--profile single` | One server with an embedded database (the default) |
| `--profile cluster` | Adds the PostgreSQL, S3, Redis-protocol, NATS and FoundationDB back ends for running several nodes |
| `--fast` | A quicker, less optimised server build for development and tests |
| `--skip-web`, `--skip-office`, `--skip-server` | Reuse what an earlier build left in `build/web/` |

`./build.sh --help` prints the full list.

## First start

Started without a configuration file, the server opens only its setup port (8080 by default) and
runs a setup wizard there. The wizard asks where to store data and then writes the configuration
file. On that first start the server prints a one-time administrator password to its error output.

[docs/deployment.md](docs/deployment.md) covers configuration, environment variables, ports, TLS,
DNS, backups, the container image and running several nodes as a cluster.

## Project layout

XploreSuite is one codebase with one Cargo workspace, defined in the root `Cargo.toml` file, and
one web app.

| Path | What it holds |
|---|---|
| [server/](server) | The mail and collaboration server; builds the `xploresuite` binary |
| [web/](web) | The web app: mail, calendar, contacts, files, settings, and the admin and account console in [web/admin/](web/admin) |
| [office/](office) | The document, spreadsheet and presentation engine: Rust crates compiled to WebAssembly, and its browser host page |
| [brand/](brand) | [brand/brand.json](brand/brand.json), the one source of the name, version, logo, fonts and themes |
| [docs/](docs) | Deployment guide and design notes |
| [tests/](tests) | The test runner, every test suite and the licence, egress and brand checks |
| [ops/](ops) | Scripts for the build server |
| [tools/](tools), [scripts/](scripts) | Build, maintenance and local development tools |
| [data/](data) | Data built into the server and editor: IP tables, spam-filter rules, fonts |
| [deploy/](deploy) | Container image and compose files (draft) |

## Testing

```sh
tests/run-all.sh                     # every suite and check, with one summary
tests/run-all.sh --list              # list the sections
tests/run-all.sh --only brand,ui-library
```

Many sections need a finished build. All test traffic goes to 127.0.0.1. Logs are written to
`build/test-logs/` in a folder per run. [tests/README.md](tests/README.md) describes each section
and what it needs.
CI runs the same sections.

### Test status

Test coverage is currently incomplete, and some tests fail:

- **Document editor engine:** many tests are skipped, because the test documents they use were
  never published by the project the engine started from. We are building our own set of test
  documents: 163 generated files and 163 made with real Microsoft Office.
- **Web app unit tests:** a small number fail (about 18 tests in 11 files) and are being fixed.
- **End-to-end and protocol tests:** these run on a dedicated build server, not on every
  contributor's machine.

## Privacy and outbound connections

A fresh install makes no outbound connection to a third-party service on its own, except what
running a mail server needs:

- DNS lookups, including the spam filter's DNS blocklists (on by default; each can be turned off)
- delivering mail to other servers, with MTA-STS, DANE and the usual delivery reports
- certificate requests to Let's Encrypt, when the administrator turns ACME on
- browser push services, only for devices that ask for push notifications

No usage telemetry and no update check are sent by default. IP-location data and spam-filter rules are built
into the binary instead of being downloaded. Optional integrations (for example OpenTelemetry,
webhooks, external storage, extra spam lists) stay off until an administrator configures them.
`tests/egress-check.sh` fails the build checks if an unlisted address appears in the code or the
built files. The full list of addresses, with the reason for each, is in
[docs/egress.md](docs/egress.md).

## Contributing, security and conduct

- [CONTRIBUTING.md](CONTRIBUTING.md) explains how to build, test and send a change.
- [SECURITY.md](SECURITY.md) explains how to report a vulnerability privately. Please do not open
  a public issue for security problems.
- [CODE_OF_CONDUCT.md](CODE_OF_CONDUCT.md) applies to everyone taking part.

## Licence

XploreSuite is free software under the GNU Affero General Public License, version 3 only
(AGPL-3.0-only). The full text is in [LICENSE](LICENSE). [NOTICE](NOTICE) and
[THIRD_PARTY_LICENSES](THIRD_PARTY_LICENSES) list the copyright and licence notices of the code
and data it includes.

XploreSuite is developed by Xploredatum Technologies LLP and contributors.

## Acknowledgements

We are grateful to the authors of the projects listed under [Built on](#built-on), and to the
authors of the other components XploreSuite includes: the [Sora](https://github.com/sora-xor/sora-font)
and [Inter](https://github.com/rsms/inter) typefaces (SIL OFL 1.1), IP geolocation by
[DB-IP](https://db-ip.com) (CC BY 4.0), [IPtoASN](https://iptoasn.com) data (PDDL 1.0), the
Stalwart spam-filter rules (MIT or Apache-2.0), the Japanese fonts used by the editor (SIL OFL 1.1),
and the many Rust crates and npm packages listed in [THIRD_PARTY_LICENSES](THIRD_PARTY_LICENSES).
Bulwark Webmail includes MIT-licensed work by Matthieu Malvache. Our changes to the server and the
admin console are listed, with dates, in [server/MODIFICATIONS.md](server/MODIFICATIONS.md) and
[web/admin/MODIFICATIONS.md](web/admin/MODIFICATIONS.md).
