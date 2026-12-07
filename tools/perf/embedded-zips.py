"""The zips embedded in a server binary (the web and office bundles), found by their end-of-central-directory records.

  python3 -I tools/perf/embedded-zips.py list <binary> [marker ...]
      Per zip: offset, size, sha256 (16 hex), member count, the sha256 (16 hex) of each wasm member (.wasm, or
      precompressed .wasm.br/.wasm.gz), and which of the given text markers its uncompressed .js/.json/.html
      members hold (to check that a build carries a change; precompressed members are not searched).
  python3 -I tools/perf/embedded-zips.py diff <binary a> <binary b> [--index N]
      Members that differ (sha256, 12 hex; "None" = missing) between one embedded zip of each binary: by default the
      zip holding a wasm member (the office bundle); --index N picks the N-th zip (0-based) instead.

Reads the whole binary into memory. Exit: 0, or 1 when a binary holds no zip (or none matching for diff).
"""
import hashlib
import io
import struct
import sys
import zipfile


def embedded_zips(path):
    """(offset, bytes, ZipFile) for every complete zip inside the file."""
    data = open(path, "rb").read()
    pos = 0
    while True:
        e = data.find(b"PK\x05\x06", pos)
        if e < 0:
            return
        pos = e + 4
        if e + 22 > len(data):
            continue
        cd_size, cd_off, clen = struct.unpack("<IIH", data[e + 12:e + 22])
        start = e - cd_size - cd_off
        if start < 0 or data[start:start + 4] != b"PK\x03\x04":
            continue
        blob = data[start:e + 22 + clen]
        try:
            yield start, blob, zipfile.ZipFile(io.BytesIO(blob))
        except zipfile.BadZipFile:
            continue


WASM = (".wasm", ".wasm.br", ".wasm.gz")


def sha(b, n):
    return hashlib.sha256(b).hexdigest()[:n]


def cmd_list(binary, markers):
    found = 0
    for start, blob, z in embedded_zips(binary):
        found += 1
        names = z.namelist()
        wasm = ";".join(f"{n}={sha(z.read(n), 16)}" for n in names if n.endswith(WASM)) or "-"
        line = f"zip at {start}: {len(blob)} bytes, sha256 {sha(blob, 16)}, {len(names)} members, wasm: {wasm}"
        if markers:
            hits = set()
            for n in names:
                if n.endswith((".js", ".json", ".html")):
                    b = z.read(n)
                    hits.update(m for m in markers if m.encode() in b)
            line += f", markers: {sorted(hits) or 'none'}"
        print(line)
    print(f"{found} embedded zip(s)")
    return 0 if found else 1


def pick(binary, index):
    for i, (_, _, z) in enumerate(embedded_zips(binary)):
        if (index is None and any(n.endswith(WASM) for n in z.namelist())) or i == index:
            return {n: sha(z.read(n), 12) for n in z.namelist()}
    return None


def cmd_diff(a, b, opts):
    index = int(opts[opts.index("--index") + 1]) if "--index" in opts else None
    za, zb = pick(a, index), pick(b, index)
    if za is None or zb is None:
        print(f"no matching zip in {a if za is None else b}")
        return 1
    changed = [n for n in sorted(set(za) | set(zb)) if za.get(n) != zb.get(n)]
    for n in changed:
        print(n, za.get(n), zb.get(n))
    print(f"{len(changed)} member(s) differ")
    return 0


def main(argv):
    if len(argv) >= 2 and argv[0] == "list":
        return cmd_list(argv[1], argv[2:])
    if len(argv) >= 3 and argv[0] == "diff":
        return cmd_diff(argv[1], argv[2], argv[3:])
    print(__doc__)
    return 2


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
