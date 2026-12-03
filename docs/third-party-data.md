# Third-party data shipped with XploreSuite

Every dataset, font or media file that XploreSuite ships and that is not source code. Each one ships
with its licence text. Code licences are in `UPSTREAM.md`; why these are bundled is in
`docs/egress.md`.

| Data | Where in the repository | Shipped in | Source and version | Licence (text) | Attribution required |
|---|---|---|---|---|---|
| IP-to-ASN table | `vendor/ipdata/asn.csv.gz` (9.0 MB) | server binary (`builtin:asn`) | IPtoASN by Frank Denis, https://iptoasn.com/, `ip2asn-v4/v6.tsv.gz` fetched 2026-12-03 | Open Data Commons PDDL v1.0 (`vendor/ipdata/LICENSE-PDDL-1.0.txt`) | No |
| IP-to-country table | `vendor/ipdata/geo.csv.gz` (4.5 MB) | server binary (`builtin:geo`) | DB-IP IP to Country Lite, December 2026, https://db-ip.com/ | CC BY 4.0 (`vendor/ipdata/LICENSE-CC-BY-4.0.txt`) | **Yes**: "IP Geolocation by DB-IP" with a link to https://db-ip.com on any page that shows a country from it; see `vendor/ipdata/README.md` |
| Spam-filter rules, tags, lists | `vendor/spam-filter/` (generated `spam-filter-rules.json.gz`, 22 KB) | server binary (`builtin:spam-filter-rules`) | stalwartlabs/spam-filter v3.0.5 (`dcb170a9`), HTTP lists disabled | MIT OR Apache-2.0 (`vendor/spam-filter/LICENSE-MIT`, `LICENSE-APACHE`) | No (keep the licence text) |
| BIZ UDGothic, BIZ UDMincho fonts | `vendor/ibis-office-resources/fonts/BIZUD*` | office zip, `assets/resources/fonts/` | Morisawa Inc. via googlefonts, from ibis-office gh-pages `fa0a4f3f` | SIL OFL 1.1 (`LICENSE` beside each font) | Keep the licence with the font |
| Add Character_GJMincho font | `vendor/ibis-office-resources/fonts/ACGJMincho/` | office zip, `assets/resources/fonts/` | Digital Agency, Government of Japan, from ibis-office gh-pages `fa0a4f3f` | SIL OFL 1.1 (`LICENSE`) | Keep the licence with the font; Reserved Font Names apply |
| Slide transition sounds (18) | `vendor/ibis-office/crates/ibis-formats/sounds/` (upstream source) | office zip, `assets/resources/sounds/` | Kenney (CC0), OpenGameArt (CC0), ibis inc. (AGPL-3.0-only) | `LICENSE` in each folder | No |
