# Stalwart WebUI: enterprise code removed

XploreSuite's admin and account console (`/admin`, `/account`) and the first-run setup wizard
are built from our own source, `web/admin`: Stalwart WebUI with every Stalwart Enterprise
(SEL, proprietary) part removed. Stalwart no longer downloads a prebuilt UI from GitHub; the
console is built as part of the web app by `tools/build-web.sh` and embedded in the server binary.

## Why

Upstream WebUI (https://github.com/stalwartlabs/webui) is dual-licensed
`AGPL-3.0-only OR LicenseRef-SEL`, with some files and code snippets under the SEL only. The
prebuilt `webui.zip` that Stalwart 1.2.2 downloads by default
(`https://github.com/stalwartlabs/webui/releases/download/v2/webui.zip`, rolling release `v2`)
is built from all of it, so it contains SEL-only code. XploreSuite allows no proprietary code,
so we build the UI ourselves from the AGPL part only.

The copy that the dev stack had downloaded before this change was moved, not deleted, to
`quarantine/sel-webui-download/` (gitignored, never committed).

## Upstream version

| | |
|---|---|
| Release Stalwart 1.2.2 downloads | `v2` (rolling tag, "Tracks the latest 2.x release") |
| `v2` points to | `v2.1.2`, commit `51f47f0f81484d49942a82525b5ba99bb7cce867` (2026-11-29 18:52:29 +0100) |
| Stripped commit (local mirror, branch `xploresuite-stripped/v2.1.2`) | `16cd95664fb0b5ec2c1e6fee6d5900e747dd1628`, tree `34baf65b6a7f66eec1d25ffe444d982336d30c58` |

## How upstream marks SEL code

REUSE / SPDX, no build-time switch:

- SEL-only files have the file header `SPDX-License-Identifier: LicenseRef-SEL`.
- Dual files wrap SEL-only lines in `SPDX-SnippetBegin` / `SPDX-SnippetEnd` blocks whose
  identifier is SEL-only.
- `LICENSES/LicenseRef-SEL.txt` is the licence text.

`tools/strip-webui-enterprise.sh <ref>` removes all three in a worktree of the local mirror,
fails on anything it cannot classify, checks no import points at a removed file, then runs
`npm ci`, `npm run typecheck` and `npm run build` and the licence gate. `web/admin` is the
stripped tree exported with `git archive` (no upstream history).

## What was removed (v2.1.2)

39 SEL-only SPDX lines before the strip, none after.

SEL snippets cut from 4 dual-licensed files (7 snippets):

| File | What the snippet did |
|---|---|
| `src/types/schema.ts` (3) | imported and re-exported the dashboard schema types; `dashboards` field of the schema |
| `src/extensions/pages.ts` (2) | imported and registered the SEL pages (`SEL_PAGES`) |
| `src/components/layout/navTree.ts` (1) | highlighted the Dashboard entry in the navigation |
| `src/pages/AdminPanel.tsx` (1) | page title for dashboard views |

32 SEL-only files removed:

- `src/extensions/pages.sel.ts` (page registrations for the features below)
- `src/features/dashboard/**` (18 files): metrics dashboard (headline tiles, charts, rankings,
  period and node selectors, live metrics store and queries)
- `src/features/tracing/**` (13 files): live tracing (live trace sessions, trace timeline,
  trace detail view for `x:Trace` records)
- `LICENSES/LicenseRef-SEL.txt`

The remaining application (login, OAuth, every schema-driven list/form/view, setup wizard,
account self-service, mail rules, vacation response, delivery troubleshooting, actions) is
AGPL and unchanged. Sign-in and administration do not depend on any removed file.

## Features the owner does not get

- **Dashboard** (server metrics overview with charts): needs the removed SEL UI and the
  server's enterprise metrics store (`x:Metric`, `x:MetricsStore`), which the AGPL server does
  not have either.
- **Live tracing** and the **trace detail view**: SEL UI, backed by the enterprise tracing
  store (`x:Trace`, `x:TracingStore`).
- Everything else the enterprise server edition adds (tenants, AI models, archiving, alerts,
  enterprise licence page) was already absent from our Stalwart build.

## Related changes

- Stalwart: the default admin Application points at `embedded://xploresuite-admin` (bundle
  embedded with `include_bytes!`); existing data stores that point at upstream's GitHub URL are
  served the embedded bundle too, and a cached copy of the upstream bundle is purged from the
  blob store on start. See `server/crates/common/src/manager/xploresuite_admin.rs`.
- Stalwart: `resources/schema/schema.json.*` (the enterprise edition's admin schema, only read
  by the removed `enterprise` build path) was moved to `quarantine/stalwart-enterprise-schema/`
  and `tools/strip-stalwart-enterprise.sh` now removes it (step 3b). The AGPL build serves
  `schema_oss.json.gz`. It is still present in the two commits made before this change (see
  "Known history" in UPSTREAM.md).
- WebUI (AGPL code, our brand patch): enterprise upsell buttons, "Try Enterprise" menu item and
  locked enterprise-only navigation entries and form fields are hidden, since this edition can
  never enable them.
- `tests/license-check.sh` fails on any SEL-only file, snippet or licence text, on `*.sel.ts`
  modules, and on any reference in vendor code to the prebuilt upstream UI download.
