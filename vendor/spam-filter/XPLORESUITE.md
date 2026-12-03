# Stalwart spam-filter rules, as bundled by XploreSuite

| | |
|---|---|
| Repository | https://github.com/stalwartlabs/spam-filter |
| Licence | `MIT OR Apache-2.0` (`LICENSE-MIT`, `LICENSE-APACHE`); both are compatible with AGPL-3.0. No Stalwart Enterprise (SEL) content. |
| Upstream tag | `v3.0.5` |
| Upstream commit | `dcb170a961de56217585b05488d8bc33150d5dec` (2026-11-27 16:26:24 +0100) |
| Snapshot | `git archive v3.0.5` without `img/` (Stalwart logos) and `.github/` |

Upstream Stalwart downloads `releases/latest/download/spam-filter-rules.json.gz` from GitHub on first
start. XploreSuite instead embeds `spam-filter-rules.json.gz` from this folder in the server binary;
the default rules URL is `builtin:spam-filter-rules` (see
`vendor/stalwart/crates/common/src/manager/mod.rs`). An operator who wants other rules sets their own
URL in Settings > Spam filter > Rules URL; nothing is fetched unless they do.

## Our changes

1. `lists/http_lists.toml`: `enable = false` on all four HTTP lists. Upstream enables them, which
   makes the server download, every 6 to 720 hours, from openphish.com, data.phishtank.com,
   disposable.github.io and gist.githubusercontent.com. Their URLs are kept so an operator can see
   what each list was and enable it, or point it at a copy they host (Settings > Lookups > HTTP).
   With a list disabled, `key_exists()` on it returns false and the rules that use it
   (`STWT_PHISHED_*`, `STWT_FREE_OR_DISP`) never fire.
2. `spam-filter-rules.json.gz` (and the ignored pretty `spam-filter-rules.json`) generated with
   upstream's `python3 generate_rules_json.py` after change 1. It is listed in upstream's
   `.gitignore`, so it is committed with `git add -f`.

Contents of the generated file: 68 rules, 18 DNSBL servers, 433 tags, 132 file extensions,
2,084 lookup keys, 4 HTTP lists (all disabled).

The DNSBL servers stay enabled: they are DNS queries (Spamhaus, SpamCop, SURBL, URIBL, Mailspike,
Barracuda, SenderScore, DNSWL and others) made while scoring inbound mail. See `docs/egress.md`.

## Refreshing

```
git -C <mirror>/spam-filter archive <tag> -- . ':!img' ':!.github' | tar -x -C vendor/spam-filter
# re-apply change 1, then:
(cd vendor/spam-filter && python3 generate_rules_json.py)
git add -f vendor/spam-filter/spam-filter-rules.json.gz
```
