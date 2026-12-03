# Bundled IP-to-ASN and IP-to-country data

These two tables are embedded in the XploreSuite server binary (`include_bytes!` in
`vendor/stalwart/crates/common/src/manager/mod.rs`) and are the default ASN/Geo source, addressed
as `builtin:asn` and `builtin:geo`. The server never downloads them. An operator who wants fresher
data can host updated files and put their URLs in the ASN settings (Settings > Network > ASN).

| File | Contents | Source | Licence |
|---|---|---|---|
| `asn.csv.gz` | `first_ip,last_ip,asn,"AS name"`, IPv4 and IPv6 | IPtoASN by Frank Denis, https://iptoasn.com/ (`ip2asn-v4.tsv.gz`, `ip2asn-v6.tsv.gz`) | Open Data Commons Public Domain Dedication and License (PDDL) v1.0, `LICENSE-PDDL-1.0.txt` |
| `geo.csv.gz` | `first_ip,last_ip,country`, IPv4 and IPv6 | DB-IP "IP to Country Lite", December 2026 release, https://db-ip.com/db/download/ip-to-country-lite (`dbip-country-lite-2026-12.csv.gz`, MD5 of the CSV `5e117aaaf41be5df502c02ca224088d0`) | Creative Commons Attribution 4.0 International, `LICENSE-CC-BY-4.0.txt` |

Snapshot taken 2026-12-03. Made with `tools/build-ipdata.py` (drops "Not routed"/AS 0 and `ZZ`
rows, merges adjacent ranges with the same value; gzip with mtime 0).

## Attribution (required by CC BY 4.0 for `geo.csv.gz`)

IP Geolocation by DB-IP (https://db-ip.com), licensed under CC BY 4.0. Changes: rows with no
country (`ZZ`) removed, adjacent ranges with the same country merged, re-compressed.

DB-IP asks that a web page which displays or uses results from the database link back to
https://db-ip.com with the text "IP Geolocation by DB-IP". Any XploreSuite page that shows a
country looked up from this table must carry that link.

## Refreshing

1. Download the four inputs above by hand into a folder outside this repository.
2. `tools/build-ipdata.py <that folder> vendor/ipdata`
3. Update the release month, checksum and date above and in `docs/third-party-data.md`.
