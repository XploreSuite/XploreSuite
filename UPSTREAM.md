# Upstream projects

XploreSuite takes **code** from four upstream projects (Stalwart, Stalwart WebUI, ibis-office, Bulwark), never their git history.

- XploreSuite is one codebase: `server/` (from Stalwart), `office/` (from ibisOffice), `web/`
  (one web app, from Bulwark, with the Stalwart WebUI admin console in `web/admin/`), `data/`
  (bundled data) and `tests/`. Each upstream's files entered as a plain-file snapshot exported
  with `git archive` from a known upstream commit (first under `vendor/<name>/`; moved with pure
  `git mv` commits on 2026-12-03, so `git log --follow` reaches the import).
- [`upstream-map.toml`](upstream-map.toml) maps every upstream path prefix to its place here
  (e.g. `stalwart:crates/` -> `server/crates/`, `bulwark:` -> `web/`, `webui:` -> `web/admin/`,
  `ibis-office:` -> `office/`; both upstream `Cargo.toml` workspaces are merged into the root
  `Cargo.toml`) and records each upstream tag and commit. `tools/upstream-map.py` translates
  paths through it; `tools/port-upstream.sh` uses it to 3-way merge upstream changes. There is no `.git`, no submodule and no upstream
  commit in this repository; XploreSuite's history starts with its own first commit.
- Full upstream clones (with history) exist **only locally**, outside this repository, in
  `../xploresuite-upstream/`, next to the repository root (see its `README.md`; override with `XPLORESUITE_UPSTREAM`). They are used to diff
  upstream releases and port fixes with `tools/port-upstream.sh`. They are never pushed and are
  never added as remotes of this repository.
- No proprietary code is allowed in any file or any commit. `tests/license-check.sh` checks the
  working tree, and `tests/license-check.sh --history` checks every commit.
- Stalwart and Stalwart WebUI are offered upstream under `AGPL-3.0-only OR <SEL id>`, where
  `<SEL id>` stands for the SPDX identifier of the SEL (Stalwart Enterprise License), which this
  repository never spells out. XploreSuite elects and distributes them under **AGPL-3.0-only**: the
  strip scripts relabel every dual expression to `AGPL-3.0-only` (`tools/relabel-agpl-only.py`),
  and `tests/license-check.sh` fails on any mention of the identifier in tracked files except the
  election sentence in `server/MODIFICATIONS.md` and `web/admin/MODIFICATIONS.md`.

## Stalwart (mail, calendar, contacts, files, login)

| | |
|---|---|
| Path | `server` |
| Repository | https://github.com/stalwartlabs/stalwart |
| Upstream licence | `AGPL-3.0-only OR <SEL id>` (dual). Code behind the `enterprise` Cargo feature is `<SEL id>` (Stalwart Enterprise License, proprietary) only. |
| Licence as used here | **AGPL-3.0-only**. All SEL-only code, the SEL licence text and the `enterprise` feature are removed before the code enters this repository, and the dual-licence SPDX expressions are relabelled to `AGPL-3.0-only` (strip step 7, 2026-12-03). |
| Upstream tag | `v1.2.2` |
| Upstream commit | `9944df8083af24022c64d586dd6ac949781ad6e2` (2026-11-30 07:47:57 +0100) |
| Strip method | Stalwart's own AGPL script `resources/scripts/ossify.py crates` (SEL-only `.rs` files removed, `scim`/`scim-proto` crate roots emptied to an AGPL stub, 2,191 SEL snippets cut from 162 dual-licensed files), removal of `LICENSES/<SEL id>.txt`, removal of the `enterprise` feature from 25 `Cargo.toml` files (and of `spam-filter`'s optional `serde_json`, used only by it), `enterprise` dropped from `--features` lists in Dockerfiles/CI. 68 paths removed in total; the list and the reasoning are in [docs/stalwart-enterprise-removal.md](docs/stalwart-enterprise-removal.md). Automated by `tools/strip-stalwart-enterprise.sh`. |
| Stripped tree in the local mirror | `tools/strip-stalwart-enterprise.sh v1.2.2` (strip key `abd979f5c5da…`, which also resolves the dead `cfg(feature = "enterprise")` conditionals) gives commit `cf85b4fb9c4a4b36dfc8057471adc2773dbc615d` on branch `xploresuite-stripped/v1.2.2-kabd979f5c5da`, tree `5c8a4c29ef702b9d98cd6761628c0c006acb4665`. (The first import used branch `xploresuite` = `a93dbb14…`, tree `d35ff747…`, made before step 7 of the strip existed.) Current strip (2026-12-03, adds strip step 3c, upstream `install.sh` removed, and step 7, the AGPL-only relabel; `tools/relabel-agpl-only.py` is part of the key): key `99aff94e6eba…`, commit `53ff86a508987b87fe5618167d13bf5b26c1b928` on branch `xploresuite-stripped/v1.2.2-k99aff94e6eba`, tree `feb0c21e54e98e9efef4e9449a3d53d27fdc4159`. `server` is this tree plus our patches below; the relabel was applied to the tree (then `vendor/stalwart`) with the same helper, and the set of relabelled files equals the pipeline's (2,341, plus our `README.md`). A stripped branch is keyed on a hash of the strip scripts and inputs, so changing the strip never reuses an old result. |

## ibis-office (DOCX/XLSX/PPTX editor, native and browser)

| | |
|---|---|
| Path | `office` |
| Repository | https://github.com/ibisjp/ibis-office |
| Licence | `AGPL-3.0-only` (also offered commercially by ibis inc.; `NOTICE` adds AGPL section 7(b) terms, including the "Powered by ibisOffice" attribution, see `office/NOTICE` and `docs/TRADEMARK.md` there) |
| Upstream tag | `v0.8.10` |
| Upstream commit | `c10a7d67cf775c201365317877e19057c05982cd` (2026-11-27 20:37:21 +0900) |
| Nested forks | ibis-office pins 9 GPUI forks by ibis inc. as git submodules. Their contents at the pinned commits are included as plain files under `office/forks/` (no submodule). `office/.gitmodules` is upstream's file, kept for reference only; git ignores it below the repository root. |

| Fork path | Repository | Pinned commit |
|---|---|---|
| `forks/gpui-base` | https://github.com/ibisjp/gpui-base | `8b6275842651227e867c20169b6d6c0e7a11706e` |
| `forks/gpui-component` | https://github.com/ibisjp/gpui-component | `2d97ffad87d21c5251125820357e0f2ba47ceb56` |
| `forks/gpui-pre` | https://github.com/ibisjp/gpui-pre | `63dd0eeb74ddfa081612bd517f57263acb34ab3b` |
| `forks/gpui-pre-apple` | https://github.com/ibisjp/gpui-pre-apple | `272edfce0b119f92e637d3d273625ac903dd0b0f` |
| `forks/gpui-pre-linux` | https://github.com/ibisjp/gpui-pre-linux | `ffc54da2af8f6c5520f8bfe7593f98f62cd3a382` |
| `forks/gpui-pre-macos` | https://github.com/ibisjp/gpui-pre-macos | `48e1e3450c4ab30821edbd89f72d79057ad92cf1` |
| `forks/gpui-pre-web` | https://github.com/ibisjp/gpui-pre-web | `6dbc49fcaaf84324b9c78d3c0bb0ef26ec1c816c` |
| `forks/gpui-pre-wgpu` | https://github.com/ibisjp/gpui-pre-wgpu | `2d25714673f78e9ea350a872bf2f10b53d07efdf` |
| `forks/gpui-pre-windows` | https://github.com/ibisjp/gpui-pre-windows | `1dd0525b32cda98a099154d6f8ff6e2864310fc1` |

## Bulwark webmail (mail/calendar/contacts/files UI)

| | |
|---|---|
| Path | `web` |
| Repository | https://github.com/bulwarkmail/webmail |
| Licence | `AGPL-3.0-only` with an additional app-store distribution permission (see `web/LICENSE`) |
| Upstream tag | `1.22.1` (tags carry no `v`) |
| Upstream commit | `c843a4a15c9ebcb433441e4de36558c423b13546` (2026-11-29 00:57:26 +0100) |

## Stalwart WebUI (admin and account console, setup wizard)

| | |
|---|---|
| Path | `web/admin` |
| Repository | https://github.com/stalwartlabs/webui |
| Upstream licence | `AGPL-3.0-only OR <SEL id>` (dual, REUSE/SPDX). The dashboard and live-tracing modules are SEL-only. |
| Licence as used here | **AGPL-3.0-only**. SEL-only files, SEL snippets and the SEL licence text are removed before import, and the dual-licence SPDX expressions are relabelled to `AGPL-3.0-only` (strip step 4b, 2026-12-03). |
| Upstream tag | `v2.1.2` (the rolling release `v2` that Stalwart 1.2.2 downloads points to this commit) |
| Upstream commit | `51f47f0f81484d49942a82525b5ba99bb7cce867` (2026-11-29 18:52:29 +0100) |
| Strip method | `tools/strip-webui-enterprise.sh v2.1.2`: 7 SEL snippets cut from 4 dual files, 32 SEL-only files and `LICENSES/<SEL id>.txt` removed, enterprise upsell dialog emptied (step 3b), 217 dual SPDX expressions relabelled to `AGPL-3.0-only` (step 4b), then `npm ci`, typecheck, build and licence gate. Details and lost features: [docs/webui-enterprise-removal.md](docs/webui-enterprise-removal.md). |
| Stripped tree in the local mirror | First import: branch `xploresuite-stripped/v2.1.2` = `16cd95664fb0b5ec2c1e6fee6d5900e747dd1628`, tree `34baf65b6a7f66eec1d25ffe444d982336d30c58` (made before the strip was keyed). Current strip (2026-12-03, keyed like Stalwart's on a hash of the script, `tools/relabel-agpl-only.py` and the upstream commit, `Strip-Key:` trailer): key `f1f27c08c3cc…`, commit `15d768e66835002e1479f7c70bb690e482e8afef` on branch `xploresuite-stripped/v2.1.2-kf1f27c08c3cc`, tree `b133296b44646967b984b9c8679c4a4b00f7319b`. `web/admin` is this tree (upstream `src/` at `web/admin/`, see `upstream-map.toml`) plus our patches (below); the 217 relabelled files and `EnterpriseUpsell.tsx` are byte-identical to it except the files our brand patches touch. |
| Build | Part of the web app: `tools/build-web.sh` -> `build/web/xploresuite-web.zip` (mounted at /webmail, /admin and /account), embedded in the Stalwart binary. Stalwart never downloads a UI bundle. |

## Our patches to upstream code

Paths in this table are relative to the component's root here (`server/`, `web/admin/`, `web/`,
`office/`; see upstream-map.toml).

One line per patch: component, files, what and why, and whether it was offered upstream.

| # | Component | Patch |
|---|---|---|
| 1 | stalwart | Stalwart Enterprise (SEL) code removed, as described above. Applied before import, so it is part of the snapshot, not a separate commit. Not for upstream (they ship SEL by design). |
| 2 | stalwart | `resources/schema/schema.json.gz`, `schema.json.sha256` (the enterprise edition's admin schema, read only by the removed `enterprise` path) moved out to `quarantine/stalwart-enterprise-schema/`; `tools/strip-stalwart-enterprise.sh` step 3b removes them on future ports. |
| 3 | stalwart | Web bundles embedded, never downloaded: `crates/common/src/manager/xploresuite_web.rs` (was `xploresuite_admin.rs`; `include_bytes!` of `build/web/xploresuite-web.zip`, mounted at `/webmail`, `/admin` and `/account`, and `build/web/xploresuite-office.zip` at `/office`; legacy GitHub URL and the earlier `embedded://xploresuite-admin` mapped to the web app); `crates/common/build.rs` (copies the zips into `OUT_DIR`, empty with a warning when missing); hooks in `crates/common/src/manager/mod.rs` (module), `application.rs` (embedded bundle: no fetch, no blob cache, cached upstream bundle purged), `defaults.rs` (every embedded bundle registered on start on its free prefixes). Not for upstream. |
| 4 | stalwart | `crates/common/src/manager/defaults.rs`: `XPLORESUITE_DEFAULT_BIND=<ip>` binds the default listeners created on first configured start to that address (dev stack: 127.0.0.1). Could be offered upstream. |
| 5 | stalwart | Product name in protocol/HTTP text users see: `crates/http/src/api/mod.rs` (Basic/Bearer realm), `crates/smtp/src/inbound/spawn.rs` (220 greeting), `crates/smtp/src/inbound/data.rs` (Received header), `crates/imap/src/lib.rs`, `crates/imap/src/op/logout.rs`, `crates/pop3/src/lib.rs`, `crates/pop3/src/op/delete.rs`, `crates/pop3/src/protocol/response.rs`, `crates/managesieve/src/lib.rs`, `crates/managesieve/src/op/logout.rs`, `crates/managesieve/src/op/capability.rs`; default names in `crates/registry/src/schema/structs_impl.rs` ("Calendar ({account})", "Address Book ({account})", alarm sender "XploreSuite Calendar", SMTP greeting expression). Crate and internal identifiers unchanged. |
| 6 | stalwart | GENERATED by `tools/apply-brand.py` (target `stalwart`) from the untouched upstream sources: `resources/html-templates/{login.html.min.gz, ui.css.min.gz, ui.js.min.gz, ui.hash}` (sign-in/consent page: XploreSuite logo, theme, fonts, shared bar, title "Sign in · XploreSuite"), `calendar-rsvp.html.min.gz` (asset hash only), `resources/schema/schema_oss.json.{gz,sha256}` (defaults as in #5; "Stalwart" -> "XploreSuite" in help texts except the product "Stalwart Keep"). Regenerate after every port. |
| 7 | webui | Enterprise (SEL) code removed before import (see above). |
| 8 | webui | GENERATED by `tools/apply-brand.py` (target `webui`): `xploresuite/theme.css` (upstream CSS variables mapped from `brand/brand.json`; imported by `AdminApp.tsx`), `xploresuite/BrandLogo.tsx` (mark from the web app's `/branding/xploresuite/`), and (via `tools/brand_targets/_admin_messages.py`) `web/locales/en/admin.json`: upstream `i18n/en.json` plus the source's inline defaults, product name replaced, converted to ICU as next-intl namespace "admin". The shell bundle, favicon, logo and `oauth-client.json` that used to go into `public/` are gone with the console's own build and sign-in (2026-12-03): the web app serves the shell and icons. |
| 9 | webui | The console runs inside the one Next.js web app (2026-12-03): source under `web/admin/` (upstream `src/` -> `web/admin/`, see `upstream-map.toml`); upstream's `index.html`, `main.tsx`, `App.tsx`, Vite config and `public/` are not carried; new `AdminApp.tsx` (providers, logo, session binding) and `AdminSurface.tsx`, rendered by the routes `app/(main)/[locale]/{admin,account,setup}/[[...path]]/page.tsx`; `react-router-dom` replaced by the shim `lib/router.tsx` (every router import in the console points at it); one sign-in: `LoginPage.tsx`, `OAuthCallback.tsx`, `services/auth/oauth.ts`, `lib/oauthClientId.ts`, `lib/basePath.ts` removed, `stores/authStore.ts` keeps no tokens, `services/api.ts` takes the token from and renews through the web session (`web/lib/admin-bridge/web-session.ts`), `components/layout/ProtectedRoute.tsx` sends to the web sign-in, `data/queryClient.ts` clears on a reset session; `import.meta.env` -> `process.env.NEXT_PUBLIC_*` (`lib/debug.ts`, `services/api.ts`, `services/jmap/client.ts`, `components/common/DynamicIcon.tsx`); `index.css` compiled by the web app's PostCSS (Tailwind `source(none)` + `@source`, no Fontsource imports). Other hooks: `i18n/index.ts` replaced by `i18n/index.tsx` (i18next API shim on the web app's next-intl; every `react-i18next`/`i18next` import in the console points at it; `data/session.ts` no longer sets the language/dir from the account), `hooks/useDocumentTitle.ts` (app name), `components/common/Logo.tsx` (default logo = BrandLogo), `components/forms/widgets/OtpAuthField.tsx` (TOTP issuer). Shell: `components/layout/TopBar.tsx` is no header bar any more (the shared XploreSuite bar is the one top bar) but the first row of the console's content (navigation toggle, command palette, sections, accounts, sign-out of the whole product); `components/layout/Sidebar.tsx` and `pages/AdminPanel.tsx` laid out below the shared bar; `pages/AdminPanel.tsx` also shows "cannot administer this server" for a 403 and takes the setup rule from `lib/setupRoute.ts` (shared with the new `pages/SetupPanel.tsx`). Enterprise UI hidden (this edition can never enable it): `components/forms/FormProvider.tsx` (`hideEnterprise` default true), `components/layout/useLayoutNavigation.ts` (enterprise-only views hidden, not shown locked), `components/lists/listActions.ts` (enterprise-only targets skipped); enterprise upsell and "Try Enterprise" removed from `TopBar.tsx`. |
| 10 | webui | One theme: the web app's (`XsThemeBridge` with the shared bar's `xs-theme`); the console's adapter `xploresuite/themeSync.ts` and the theme bootstrap of `main.tsx` were removed (2026-12-03), and `stores/uiStore.ts` no longer keeps or applies a theme of its own. The app's own theme toggle stays removed from `TopBar.tsx` (the bar's toggle is the only one). |
| 11 | bulwark | GENERATED by `tools/apply-brand.py` (target `bulwark`): `public/branding/xploresuite/` (shared shell bundle), `app/xploresuite.css` (every upstream `--color-*`, font, radius and Tailwind duration variable mapped onto the five-theme `--xs-*` tokens of `public/branding/xploresuite/xs-tokens.css`, 2026-12-03), `components/ui/theme/themes.generated.ts` (theme table, storage keys, event name and pre-paint script for `theme-runtime.ts`), `public/themes.json` + `public/themes/xploresuite/theme.css` (one forced XploreSuite theme), `xploresuite/lite-config.json` (app name "XploreSuite Mail", `noThirdPartyTraffic: true`, source URL from `brand/brand.json`), `xploresuite/lite-policy.json` (built-in themes disabled), `components/xploresuite/xs-brand.generated.ts`, `xploresuite/overlay/` and `overlay-src/` (logos/icons swapped into the build copy only). |
| 12 | bulwark | Hand patches: `app/(main)/layout.tsx` (theme CSS, shell head tags, theme bridge), `app/(main)/[locale]/login/page.tsx` (straight to the Stalwart OAuth sign-in in the Stalwart build), `hooks/use-document-title.ts` (leaves the title to the shell; unread count no longer in the tab title), `components/layout/mv-top-bar.tsx` (live wordmark), `scripts/lite/lib.mjs` (`LITE_CONFIG_EXTRA` / `LITE_POLICY_EXTRA` merge; app name in the served page's messages). New: `components/xploresuite/{xs-head,xs-sign-in,xs-theme-bridge,xs-wordmark}.tsx` (`xs-head` also loads the pre-paint `xs-theme-boot.js`), `components/ui/theme/theme-runtime.ts`. Design tokens (2026-12-03): literal colours, font stacks and motion values in about 110 upstream files outside `components/ui/` were replaced by the theme's semantic classes and tokens (Tailwind palette classes such as `text-red-600` -> `text-destructive`, `bg-amber-50` -> `bg-warning-soft`; backdrops -> `bg-scrim`; CSS literals -> `var(--xs-*)`), with `--color-{success,warning,destructive,info}-soft` and `--color-scrim` added to `app/theme-inline.css`. Re-apply after a port with `tests/check-design-tokens.py` (it lists every literal left; the data ones are in `tests/design-tokens-allowlist.txt`). Packaged by `tools/build-web.sh`. |
| 13 | ibis-office | GENERATED by `tools/apply-brand.py` (target `ibis`): `www/xploresuite/` (shell bundle, `xs-ibis.js` page glue, `manifest.webmanifest`), `crates/ibis-office-shell/src/xploresuite.rs` (names, source URL, colours, mark, start-screen and About brand blocks; since 2026-12-03 also `ThemeTokens`/`THEMES` for the five themes x light/dark and `apply_theme`, which picks the theme named by `<html data-xs-theme>`; `xs-ibis.js` fires the appearance change when the theme or mode changes). Hand patches, one line each: `crates/ibis-office-shell/src/{lib.rs, palette.rs, start_view.rs, about.rs, host.rs}` (`palette.rs` `follow()` also re-applies on a theme switch, `crate::xploresuite::theme_changed()`), `www/main.ts`, `www/index.html`. "Powered by ibisOffice" and the ibisOffice credit are kept (ibis TRADEMARK terms); the About dialog links the AGPL source. |
| 14 | stalwart | 203 dead `cfg(feature = "enterprise")` conditionals in 80 `.rs` files resolved by `tools/remove-dead-enterprise-cfg.py` (2026-12-03). Part of the strip pipeline (step 7), so it is reproduced on every port, never merged by hand. Not for upstream. |
| 15 | stalwart | `README.md`: "Modified version" notice at the top; the License section states AGPL-3.0-only instead of offering the Enterprise licence, whose text is not included (2026-12-03). Not for upstream. |
| 16 | stalwart | `MODIFICATIONS.md` added: the dated list of our changes that AGPL-3.0 section 5(a) requires (2026-12-03). Every later change to `server` adds a line there. |
| 17 | stalwart, bulwark, ibis-office | No third-party traffic by default (egress-rewire): builtin ASN/Geo and spam rules (`crates/common/src/manager/{defaults.rs,mod.rs}`, `crates/registry/src/schema/structs_impl.rs`, `resources/schema/schema_oss.json.{gz,sha256}` defaults on top of #6), upstream `install.sh` moved to `.upstream-unused/` (then out of the tree, #20), Bulwark `scripts/lite/lib.mjs` (`noThirdPartyTraffic` default, CSP fence), ibis-office `crates/ibis-office-shell/src/{resource_list.rs,font_setup.rs}` (browser build reads its own resource lists). Full list: `docs/egress.md` ("Patches"). Not for upstream (2026-12-03). |
| 18 | bulwark, webui | One web test suite (2026-12-03): `vitest.config.ts` (also excludes `e2e/**`; the console's co-located tests are collected with the web app's), `vitest.setup.ts` (the `next-intl` mock is partial: real `createTranslator`/`NextIntlClientProvider`, `useMessages()` empty, so the console's i18n shim runs under it), `package.json` (`test:e2e`), `.gitignore` (Playwright output). New: `playwright.config.ts` (one config: our `e2e/` specs plus upstream's unchanged `scripts/lite/smoke/lite-stalwart.spec.ts` serving-contract test as a project; upstream's other Playwright configs stay as they are), `e2e/` (console and theme specs, `e2e/support/xs-stalwart.mjs`: upstream's Stalwart emulator from `scripts/lite/lib.mjs` plus a stand-in for Stalwart's OAuth, JMAP and admin API on 127.0.0.1), `lib/__tests__/vitest-setup-next-intl.test.tsx`. No upstream file moved. Not for upstream. |
| 19 | stalwart, webui | AGPL-only relabel (2026-12-03): every dual `AGPL-3.0-only OR <SEL id>` SPDX expression rewritten to `AGPL-3.0-only` by `tools/relabel-agpl-only.py`, now a strip step (Stalwart step 7, WebUI step 4b): 2,342 files in `server` (file headers, 11 `Cargo.toml` `license` fields, `api/v1/openapi.yml`, `README.md`) and 217 in `web/admin`. Copyright lines unchanged. Election sentence in both `MODIFICATIONS.md`. Not for upstream (they ship the dual licence by design). |
| 20 | stalwart | `README.md` licence paragraph (AGPL-only election, no dual-header wording); `resources/scripts/ossify.py` assembles the SEL identifier at run time instead of writing it literally (same behaviour); upstream `install.sh` and our `.upstream-unused/README.md` removed from the tree (copy in git-ignored `quarantine/stalwart-upstream-unused/`), strip step 3c removes `install.sh` on ports (2026-12-03). Not for upstream. |
| 21 | webui | Enterprise upsell dialog `components/common/EnterpriseUpsell.tsx` renders nothing (props kept, callers `Sidebar.tsx` / `DynamicList.tsx` unchanged): no `license.stalw.art/trial` or `stalw.art/compare` link. Generated by `tools/strip-webui-enterprise.sh` step 3b, which also stops on any `license.stalw.art` link left; host removed from `tests/egress-allowlist.txt` (2026-12-03). Not for upstream. |
| 22 | webui | Brand-only: `components/bootstrap/BootstrapScreens.tsx` (`WizardShell`): the setup wizard's own logo header removed, the shared XploreSuite bar above already shows the logo; top padding of the wizard content raised to keep the spacing (2026-12-03). |
| 23 | webui | `README.md`: "Modified version" notice at the top and an AGPL-3.0-only License section (the Enterprise licence text is not included); `MODIFICATIONS.md` added, the dated list of our changes that AGPL-3.0 section 5(a) requires (2026-12-03). |
| 24 | bulwark | Office documents in Files (2026-12-03): new `components/xploresuite/office/` (`xs-office.ts` routing/state, `xs-office-jmap.ts` FileNode load and save with optimistic concurrency, `xs-office-drafts.ts` IndexedDB drafts, `xs-office-editor.tsx` the editor embedded through ibis's host API, `xs-office-host.tsx` ?edit= address, New buttons, office start view ?office=); hooks in `components/files/files-app.tsx` (office files open in the XploreSuite editor instead of WOPI, New bar, start view, the folder permalink keeps ?edit=/?office=); `tools/build-web.sh` sets `NEXT_PUBLIC_XS_OFFICE_URL=/office/`. Not for upstream (XploreSuite integration). |
| 25 | bulwark | `components/settings/about-data-settings.tsx` shows the XploreSuite About (`components/xploresuite/xs-about.tsx`: product, version, source link, credits from the shell tokens, "Powered by ibisOffice"); `hooks/use-document-title.ts` sends the view's detail to the shared bar (`setTitleDetail`), keeping the unread count ("Inbox (1) · Mail · XploreSuite"); `components/layout/navigation-rail.tsx` marks the rail logo (`data-xs-rail-logo`), hidden under the shared bar by the generated CSS (2026-12-03). Not for upstream. |
| 26 | bulwark, webui | Motion from brand tokens (2026-12-03; merged into the five themes the same day): each theme's `motion` in `brand/brand.json` -> `--xs-dur-*`/`--xs-ease-*` in `xs-tokens.css`, with `--xs-motion-fast/base/slow` kept as aliases; the generated `app/xploresuite.css` (Bulwark) and `xploresuite/theme.css` (console) map Tailwind's default transition, `duration-*`, `ease-*` and the enter/exit animations to them, and honour `prefers-reduced-motion`. Generated, no hand edits to upstream files. |
| 27 | ibis-office | One product name (2026-12-03): no ibisOffice name, logo or version outside the editor's About, which keeps "Powered by ibisOffice", the project link and the copyright. Menu-bar mark and app menu (`crates/ibis-office-shell/src/{chrome.rs,app.rs}`), Help opens the brand helpUrl and Source Code the brand sourceUrl, Keyboard Shortcuts line removed (no dialog exists) (`chrome_defaults.rs`), start screen without version/Powered-by/help-request panel (`start_view.rs`), About (`about.rs`), window titles (`editor.rs`, `save.rs`, `rename_file.rs`, `host_editor.rs`), default user name (`user_name.rs`), UI texts (`crates/ibis-office-base/src/i18n.rs` `{app}`, `i18n/{en,ja}/{docx,fix,pptx,shell,xlsx}.tsv`), document metadata: app.xml Application, XLS WRITEACCESS, ODP generator, HTML Generator, PDF Creator/Producer (`crates/ibis-formats/src/{save/mod.rs,save/docx.rs,save/xlsx.rs,xls_write.rs}`, `crates/ibis-odf/src/odp_write.rs`, `crates/ibis-office-xlsx/src/{clipboard_html.rs,sheet_html.rs}`, `crates/ibis-office-app/src/pdf_vector.rs`; `crates/ibis-ooxml/src/package.rs` `is_modified()` keeps unchanged saves byte-identical), comment/author defaults (`crates/ibis-doc-model/src/{xploresuite_brand.rs,lib.rs,flow.rs}`), samples (`crates/ibis-office-docx/src/quick_parts.rs`, `crates/ibis-office-pptx/src/photo_album.rs`), loader texts (`www/{boot.ts,main.ts,host-loader.ts}`). Checked by `tests/ibis-branding-check.sh`. Not for upstream. |
| 28 | ibis-office | Locale-driven defaults in the browser build (2026-12-03): `navigator.languages` picks currency, date order and formats (region) and fonts (language; Japanese fonts only for ja): `crates/ibis-calc/src/{regional.rs,lib.rs,input.rs,eval/convert.rs}`, `crates/ibis-office-xlsx/src/{toolbar.rs,custom_format.rs,pivot_fields.rs,cell_edit.rs,import_text.rs,text_columns.rs}`, `crates/ibis-formats/src/{blank.rs,new_file.rs}` (new files: bundled IBM Plex Sans, Letter in the US else A4), `crates/ibis-office-app/src/lib.rs`. Native builds keep upstream's defaults. Could be offered upstream. |
| 29 | ibis-office | Theme and motion from brand tokens (2026-12-03): generated `crates/ibis-office-shell/src/xploresuite.rs` (the chosen theme's fonts, corners, colours incl. surfaces/borders/selection, motion) read by the chrome; `menu_bar.rs`, `chrome/data_table.rs` (`reorder_move()`, used by `chrome/virtual_table.rs`, `toolbar_preview.rs`) animations use the theme's motion and honour reduced motion; `sheet_metrics.rs` `selection_color()` is the chosen theme's primary (call sites in `ibis-office-xlsx/src/{sheet_ui,range_field,workspace_hooks}.rs`; was the constant `SELECTION_COLOR`). Host API: `HostFailure.silent` (`crates/ibis-office-shell/src/{host.rs,host_editor.rs}`, `www/{ibisoffice-host.ts,ibisoffice-host.d.ts}`, `docs/web-embedding{,-ja}.md`): the page shows its own save-failure UI. `silent` could be offered upstream. |
| 30 | stalwart | Extends #5 (2026-12-03): every server text takes the product name from generated `crates/trc/src/brand.rs` (`tools/apply-brand.py` target `stalwart`, from `brand/brand.json`): #5's literals plus IMAP ID (`crates/imap/src/op/capability.rs`), JMAP sieve `implementation` (`crates/jmap-proto/src/request/capability.rs`), iCalendar PRODID, User-Agent and daemon name (`crates/common/src/lib.rs`), User-Agents in `crates/utils/src/http.rs`, `crates/telemetry/src/transport/sender.rs`, `crates/directory/src/backend/oidc/config.rs`, SMTP HELP URL (`crates/smtp/src/inbound/session.rs`), LMTP Received and Sieve MDN Reporting-UA (`crates/email/src/sieve/ingest.rs`), OpenPGP/MIME preamble (`crates/crypto/src/pgp/encrypt.rs`, `trc` path dependency added), Sieve `env.name` (`crates/common/src/config/mailstore/scripts.rs`), OAuth provider name (`crates/common/src/config/network.rs`), start/stop events (`crates/trc/src/event/enums_impl.rs`), `--help` and console banners, bootstrap notice and error texts (`crates/common/src/manager/{boot,console,application,schema}.rs`, `crates/store/src/build/registry.rs`, `crates/jmap/src/registry/mapping/bootstrap.rs`, `crates/main/src/cpu.rs`). Protocol and derivation identifiers (`vnd.stalwart.*`, Exchange GUID contexts, `/o=Stalwart`) kept. |
| 31 | bulwark | No upstream product name a user sees (2026-12-03): all 36 `locales/*/*.json` rewritten by `tools/brand_targets/bulwark.py` (per-language grammar; the build-time rename stays as a safety net); product name from generated `components/xploresuite/xs-brand.generated.ts` in `lib/{product-name,totp-issuer,vcard,calendar-ics-export,mdn,phishing-report,phishing-report-arf,extension-package,plugin-storage,email-headers,default-collection-name}.ts`, `lib/jmap/{client,bulwark-metadata}.ts`, `lib/sieve/{server-rules,parser,generator}.ts` (old markers still read), `lib/connector/registry.ts`, `lib/plugin-sandbox/host-api.ts`, `lib/desktop/{dialog-surface,policy-schema}.ts` (+ regenerated `desktop-policies/*/Bulwark.adml`), `lib/auth/stalwart-login-request.ts`, dialog, tour, theme and email-viewer components; default logo and favicon paths under `/branding/xploresuite/` (`lib/lite-config.ts`, `lib/admin/types.ts`, `hooks/use-config.ts`, `app/(main)/layout.tsx`, `components/settings/files-settings.tsx`); `public/sw.js` notification fallbacks; `scripts/lite/{lib,postbuild}.mjs` (manifest description, LITE-README from `xploresuite/lite-readme.md`); log and comment texts; unit tests updated. |
| 32 | webui | OTP QR `image=` points at this server's `/branding/xploresuite/icon-192.png` (the web app's, under its mount) instead of `stalw.art` (`components/forms/widgets/OtpAuthField.tsx`); setup wizard `t()` fallbacks without the upstream name (`components/bootstrap/{BootstrapScreens,BootstrapWizard}.tsx`) (2026-12-03). |
| 33 | stalwart | Admin dashboard and live tracing (2026-12-03, our own clean-room code, `docs/dashboard.md`): new `crates/common/src/telemetry/xs_ops/` and `crates/http/src/api/xs_ops.rs` (`/api/xs/...`, SSE live tracing) on our dependency-free crate `server/crates/xs-telemetry`; hook lines in `crates/common/src/telemetry/mod.rs`, `crates/services/src/lib.rs`, `crates/http/src/api/mod.rs`, `crates/{common,http}/Cargo.toml`. Web Push e2e test switch `XPLORESUITE_TEST_PUSH_LOOPBACK=1` (new `crates/utils/src/xs_push.rs`; `crates/jmap/src/push/set.rs`, `crates/services/src/state_manager/http.rs`), default behaviour unchanged. Every hook line: `docs/ops-patches.md`. |
| 34 | webui | Dashboard and Live tracing pages (2026-12-03, our own code in `features/xsDashboard/`, `features/xsTracing/`): registered in `extensions/pages.ts`, navigation entries added in `data/session.ts` (`withXsNavigation`). Their strings (`features/xsDashboard/xs.en.json`) are folded into the console's one catalog by `tools/brand_targets/_admin_messages.py`. |
| 35 | bulwark | Direct (relay-free) Web Push to the user's own server (2026-12-03, `docs/web-push.md`): our `lib/xploresuite/direct-push*.ts`, `components/xploresuite/{xs-direct-push-settings.tsx,use-direct-push-sync.ts}`, `public/{xs-sw.js,xs-push-logic.js}`; hooks in `lib/{web-push,app-update,sign-out-cleanup}.ts`, `lib/jmap/{client,client-interface}.ts`, `components/settings/notification-settings.tsx`, `components/push-notification-prompt.tsx` (`docs/ops-patches.md`). |

Every change to `server` or `web/admin` must also add a dated line to that directory's `MODIFICATIONS.md`.

## Porting upstream releases and fixes

`tools/port-upstream.sh <component> <from-ref> <to-ref>` does the mechanical part:

1. It works in the local mirror `../xploresuite-upstream/<component>`
   (fetching tags from GitHub if a ref is missing).
2. For **stalwart** it first strips both refs with `tools/strip-stalwart-enterprise.sh` (in a git
   worktree under `xploresuite-upstream/worktrees/`, never inside this repository), so the diff
   only ever contains AGPL code. For **ibis-office** it adds the diffs of every `forks/gpui-*`
   fork whose pinned commit changed. **bulwark** is a plain diff.
3. It writes the diff to `build/port/`, rewrites every path through `upstream-map.toml`
   (`*.mapped.patch`; hunks of files we merged by hand, such as the upstream `Cargo.toml`
   workspaces, go to `*.manual.patch` and are listed), and applies it with `git apply --3way`,
   so our own patches are merged, not overwritten. `--dry-run` only checks
   whether the patch would apply.
4. It runs `tests/license-check.sh` and prints next steps. It never commits.
5. All or nothing: on conflicts, a failed apply or a failing licence check it restores
   every path the component maps to back to HEAD and keeps the attempted state in a git stash plus a
   `build/port/*.conflicts.diff` (nothing is deleted). `tests/port-tool-test.sh` proves this on a
   synthetic mirror.

Then, by hand:

1. Read the upstream changelog between the two refs.
2. Review `git diff` of the mapped paths, resolve conflict markers, keep our patches; apply the
   merge-by-hand hunks.
3. Build and run the tests (`README.md`); `tests/license-check.sh` must pass.
4. Update this file: tag, full commit, date, nested fork commits (ibis-office), stripped-tree
   commit (stalwart and webui, branch `xploresuite-stripped/<tag>-k<key>` in the mirror), and the patch
   list; for stalwart and webui also `server/MODIFICATIONS.md` / `web/admin/MODIFICATIONS.md`.
5. Update `upstream-map.toml` (tag, commit). Commit: `upstream(<component>): <old-tag> -> <new-tag>`. Run `tests/license-check.sh --history`.

A single upstream fix can be ported the same way with `<from-ref>` = its parent and
`<to-ref>` = the fix commit.

Keep each of our patches small and single-purpose, and prefer hooks or extension points upstream
would accept over invasive edits; that keeps ports cheap.
