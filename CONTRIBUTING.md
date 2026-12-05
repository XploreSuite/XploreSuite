# Contributing to XploreSuite

Thank you for helping. XploreSuite is alpha software, so things change quickly; please open an
issue to discuss a larger change before you start on it.

By taking part you agree to follow the [Code of Conduct](CODE_OF_CONDUCT.md). Security problems
go through private reporting, not public issues; see [SECURITY.md](SECURITY.md).

## Building

The requirements and build options are in the [README](README.md#requirements). In short:

```sh
./build.sh            # theme files, web app, document editor, server -> bin/xploresuite
./build.sh --fast     # quicker server build for development and tests
```

A full build needs several cores, plenty of memory and at least 10 GB of free disk. Build logs are
written to `build/logs/` in the repository.

## Testing

```sh
tests/run-all.sh                          # everything, one summary at the end
tests/run-all.sh --list                   # the sections
tests/run-all.sh --only ui-library,brand  # just some of them
```

[tests/README.md](tests/README.md) explains each section and what it needs (some need a finished
build, a few need a running local instance). Sections that cannot run are reported as skipped,
never as passed. Tests only talk to 127.0.0.1. CI runs the same sections on every push and pull
request ([.github/workflows/ci.yml](.github/workflows/ci.yml)).

Add or update tests with your change: a bug fix comes with a test that fails without it, and a
new feature covers both the normal case and the error cases.

## Branches and pull requests

1. Fork the repository (or create a branch, if you have write access) and branch from `main`.
2. Make one focused change per pull request.
3. Run the test sections your change touches, and say in the pull request which ones you ran.
4. Open a pull request against `main` and fill in the template.
5. Pull requests are merged with **squash merge**, so the pull request title becomes the commit
   message on `main`. Write the title in the commit style below.

## Commit messages

Follow the style of the existing history, as `git log --oneline` shows it: the area first, a colon, then what
changed and why, in plain words.

```
settings: Paper size (Auto / A4 / Letter), a synced account setting
office: a new Document takes Settings > Paper size
ui SmartCard: a meta row holding a copy chip centres its icon, label and chip on one line
```

Use the part of the product as the area (`mail`, `calendar`, `files`, `office`, `admin`, `ui`,
`server`, `brand`, `tests`, `docs` and so on).

## Sign your commits (DCO)

XploreSuite is licensed under AGPL-3.0-only, and contributions are accepted under the same licence
(inbound = outbound). To confirm that you have the right to submit your work under it, every
commit must carry a `Signed-off-by` line, as described by the
[Developer Certificate of Origin](https://developercertificate.org). Git adds the line for you:

```sh
git commit -s
```

The name and email in the line must be yours. To add a missing sign-off to the last commit, run
this command:

```sh
git commit --amend -s --no-edit
```

## Licences of new code and dependencies

- Only contribute code you wrote yourself or code under a licence compatible with
  AGPL-3.0-only. No proprietary code, and no code under licences that conflict with the AGPL.
- New Rust crates and npm packages must have a licence on the allow-list. The `licence` section
  of the test runner checks this with `tests/deps-license-check.py`
- `NOTICE` and `THIRD_PARTY_LICENSES` are generated files. Do not edit them by hand; regenerate
  them with `tools/gen-notices.sh`
- New bundled data (fonts, tables, rules) needs its licence recorded in
  [docs/third-party-data.md](docs/third-party-data.md)

## Design rules for the user interface

XploreSuite looks and behaves as one product. Two checks enforce that:

- **Use the component library.** Every visible part of the web app and the editor's host page
  renders from the one component library in [web/components/ui](web/components/ui). Do not add
  raw styled buttons, inputs, selects, dialogs or menus, third-party UI kits, or a second version
  of a control that already exists. Screens own their layout (flex, grid, spacing); the library
  owns the look. Areas listed in `tests/ui-library-strict.txt` fail on any offender. Check with
  `python3 -I tests/check-ui-library.py`
- **Use the theme tokens.** Colours, fonts, radii, shadows and motion come from the theme tokens
  generated from [brand/brand.json](brand/brand.json), never hard-coded values. Every screen must
  work in all five themes, in light and dark. Check with
  `python3 -I tests/check-design-tokens.py`
- **Changing a token.** Edit [brand/brand.json](brand/brand.json), regenerate the theme files and
  commit them in the same change. The generator is `python3 -I tools/apply-brand.py`

## Product names in user-facing text

The product is called XploreSuite everywhere a user, or their browser, can see it. Do not put the
names of the projects XploreSuite started from into user-facing text: screen text, translations,
page titles, headers, storage keys, cookie names, element ids or classes, or saved documents. The
brand check (section `brand` of the test runner) fails on any such name. Credits to those projects
belong only in the licence files, [UPSTREAM.md](UPSTREAM.md) and the About screen. To run the
check on its own:

```sh
tests/brand-check.sh
```

## Translations

User-facing text lives in the locale catalogs under `web/locales/` and new strings go there rather
than in the code. Keep the brand rule above in every language.

## Questions

If something here is unclear, [open an issue](https://github.com/XploreSuite/XploreSuite/issues) and ask.
