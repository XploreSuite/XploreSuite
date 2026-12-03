# Files the ibis-office web build fetches on demand, served from our own bundle

Upstream's browser build reads `docs/font-list.txt` and `docs/resource-list.txt` from
`raw.githubusercontent.com` and downloads the files they name from `ibisjp.github.io`. XploreSuite
serves them from the office app itself (`/office/assets/resources/`), staged into the bundle by
`tools/stage-office-resources.py`; see `docs/egress.md`.

## Fonts (this folder)

Copied unchanged from ibis-office's GitHub Pages branch (`gh-pages`, commit
`fa0a4f3f64389e6d89f67a76a43763814bd5a1cd`, 2026-11-27), with the licence and readme files that sit
beside each font there. SHA-256 checked against upstream's `docs/font-list.txt` (v0.8.10) at staging.

| Folder | Font | Licence | SHA-256 |
|---|---|---|---|
| `fonts/BIZUDGothic/` | BIZ UDGothic Regular 1.051 (Morisawa Inc., from googlefonts/morisawa-biz-ud-gothic) | SIL OFL 1.1 (`LICENSE`) | `7d2b48d84ef4e65c9f85bcf65fb1fb41c92b134be641fab6a7141d597c9a92b0` |
| `fonts/BIZUDMincho/` | BIZ UDMincho Regular 1.06 (Morisawa Inc., from googlefonts/morisawa-biz-ud-mincho) | SIL OFL 1.1 (`LICENSE`) | `468ee6d9b149ca144809e03841bf18740ecf014e055a00da6ecaf1aaf4165af2` |
| `fonts/ACGJMincho/` | Add Character_GJMincho (Digital Agency, Government of Japan) | SIL OFL 1.1 (`LICENSE`; `Licence.txt` is the agency's dual-licence statement, OFL chosen) | `8e660718fb4480a044f0848a83d718d16cd016b53ada4476e587f328ae39dd85` |

BIZ UDGothic and BIZ UDMincho are what the browser build's PDF export falls back to for characters
the viewer has no font for (ids `BIZUDGothic` / `BIZUDMincho` in the font list).

Not bundled: **IPAmj Mincho** (`ipamjm.ttf`, IPA Font License v1.0, 46.7 MB, 31 MB compressed). It
would take the office zip from about 52 MB to about 83 MB of Stalwart's 100 MB application limit. The
local font list leaves it out, so Setup does not offer it. An operator who needs it can host
upstream's file and give the editor a `resources.fontListUrl` that lists it.

## Transition sounds

Not copied here: they are already part of the ibis-office source, in
`vendor/ibis-office/crates/ibis-formats/sounds/` (Kenney and OpenGameArt sounds under CC0 1.0, ibis
inc.'s own under AGPL-3.0-only; each folder has its `LICENSE` and `README.md`). The staging tool copies
each one with its licence to `assets/resources/sounds/<id>/`.
