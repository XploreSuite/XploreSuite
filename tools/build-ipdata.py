#!/usr/bin/env python3
# SPDX-License-Identifier: AGPL-3.0-only
"""Build the IP-to-ASN and IP-to-country tables that XploreSuite embeds in the server binary.

Inputs (downloaded by hand from the publishers, never by the server):
  ip2asn-v4.tsv.gz, ip2asn-v6.tsv.gz   https://iptoasn.com/            PDDL v1.0 (public domain)
  dbip-country-lite-YYYY-MM.csv.gz     https://db-ip.com/db/download/ip-to-country-lite  CC BY 4.0

Outputs (Stalwart's ASN/Geo CSV format, read by crates/common/src/network/asn.rs):
  vendor/ipdata/asn.csv.gz   first_ip,last_ip,asn,"AS name"
  vendor/ipdata/geo.csv.gz   first_ip,last_ip,CC

Rows that carry no information are dropped (iptoasn "Not routed" / AS 0, DB-IP "ZZ"), and adjacent
ranges with the same value are merged. Output is gzip with mtime 0, so the same inputs give the same
bytes.

  tools/build-ipdata.py <input-dir> <output-dir>
"""
import csv
import glob
import gzip
import io
import ipaddress
import os
import sys


def merged(rows):
    """rows: iterable of (first, last, value) with ipaddress objects, sorted. Merge touching ranges."""
    cur = None
    for first, last, value in rows:
        if cur and cur[2] == value and first.version == cur[1].version and int(first) == int(cur[1]) + 1:
            cur = (cur[0], last, value)
            continue
        if cur:
            yield cur
        cur = (first, last, value)
    if cur:
        yield cur


def write_gz(path, lines):
    buf = io.BytesIO()
    with gzip.GzipFile(filename="", mode="wb", fileobj=buf, mtime=0, compresslevel=9) as gz:
        for line in lines:
            gz.write(line.encode("utf-8"))
    with open(path + ".new", "wb") as f:
        f.write(buf.getvalue())
    os.replace(path + ".new", path)
    return len(buf.getvalue())


def asn_rows(src):
    rows = []
    for name in ("ip2asn-v4.tsv.gz", "ip2asn-v6.tsv.gz"):
        with gzip.open(os.path.join(src, name), "rt", encoding="utf-8") as f:
            for line in f:
                parts = line.rstrip("\n").split("\t")
                if len(parts) < 5 or parts[2] == "0":
                    continue
                first, last = ipaddress.ip_address(parts[0]), ipaddress.ip_address(parts[1])
                rows.append((first, last, (int(parts[2]), parts[4].replace('"', "'").strip())))
    rows.sort(key=lambda r: (r[0].version, int(r[0])))
    for first, last, (asn, desc) in merged(rows):
        yield f'{first},{last},{asn},"{desc}"\n'


def geo_rows(src):
    files = sorted(glob.glob(os.path.join(src, "dbip-country-lite-*.csv.gz")))
    if not files:
        sys.exit("no dbip-country-lite-*.csv.gz in " + src)
    rows = []
    with gzip.open(files[-1], "rt", encoding="utf-8") as f:
        for first, last, cc in csv.reader(f):
            if cc == "ZZ" or len(cc) != 2:
                continue
            rows.append((ipaddress.ip_address(first), ipaddress.ip_address(last), cc))
    rows.sort(key=lambda r: (r[0].version, int(r[0])))
    for first, last, cc in merged(rows):
        yield f"{first},{last},{cc}\n"


def main():
    if len(sys.argv) != 3:
        sys.exit(__doc__)
    src, out = sys.argv[1], sys.argv[2]
    os.makedirs(out, exist_ok=True)
    for name, gen in (("asn.csv.gz", asn_rows), ("geo.csv.gz", geo_rows)):
        lines = list(gen(src))
        size = write_gz(os.path.join(out, name), lines)
        print(f"{name}: {len(lines)} ranges, {size} bytes")


if __name__ == "__main__":
    main()
