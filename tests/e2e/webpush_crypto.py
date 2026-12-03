# SPDX-FileCopyrightText: 2026 XploreSuite contributors
# SPDX-License-Identifier: AGPL-3.0-only
"""Web Push receiver-side crypto in pure Python (standard library only).

Used by the e2e tests to check the server's Web Push messages independently of
the server's own code:

- P-256 key generation, ECDH and ECDSA (ES256) signature verification
- RFC 8291 / RFC 8188 "aes128gcm" decryption (HKDF-SHA256 + AES-128-GCM)
- VAPID (RFC 8292) Authorization header parsing and JWT verification

Slow and NOT constant-time: test code only, never for real secrets.
`python3 -I webpush_crypto.py` runs the self-test against RFC 8291 Appendix A.
"""

import base64
import hashlib
import hmac
import json
import secrets
import struct

# ---------------------------------------------------------------- base64url


def b64u_dec(s):
    s = s.strip()
    return base64.urlsafe_b64decode(s + "=" * (-len(s) % 4))


def b64u_enc(b):
    return base64.urlsafe_b64encode(b).rstrip(b"=").decode()


# ---------------------------------------------------------------- P-256

P = 0xFFFFFFFF00000001000000000000000000000000FFFFFFFFFFFFFFFFFFFFFFFF
A = P - 3
B = 0x5AC635D8AA3A93E7B3EBBD55769886BC651D06B0CC53B0F63BCE3C3E27D2604B
N = 0xFFFFFFFF00000000FFFFFFFFFFFFFFFFBCE6FAADA7179E84F3B9CAC2FC632551
G = (0x6B17D1F2E12C4247F8BCE6E563A440F277037D812DEB33A0F4A13945D898C296,
     0x4FE342E2FE1A7F9B8EE7EB4A7C0F9E162BCE33576B315ECECBB6406837BF51F5)


def on_curve(pt):
    x, y = pt
    return (y * y - (x * x * x + A * x + B)) % P == 0


def point_add(p1, p2):
    if p1 is None:
        return p2
    if p2 is None:
        return p1
    (x1, y1), (x2, y2) = p1, p2
    if x1 == x2 and (y1 + y2) % P == 0:
        return None
    if p1 == p2:
        lam = (3 * x1 * x1 + A) * pow(2 * y1, -1, P) % P
    else:
        lam = (y2 - y1) * pow(x2 - x1, -1, P) % P
    x3 = (lam * lam - x1 - x2) % P
    return (x3, (lam * (x1 - x3) - y1) % P)


def scalar_mult(k, pt):
    result = None
    addend = pt
    while k:
        if k & 1:
            result = point_add(result, addend)
        addend = point_add(addend, addend)
        k >>= 1
    return result


def encode_point(pt):
    return b"\x04" + pt[0].to_bytes(32, "big") + pt[1].to_bytes(32, "big")


def decode_point(raw):
    if len(raw) != 65 or raw[0] != 4:
        raise ValueError("not an uncompressed P-256 point")
    pt = (int.from_bytes(raw[1:33], "big"), int.from_bytes(raw[33:], "big"))
    if not on_curve(pt):
        raise ValueError("point not on P-256")
    return pt


def generate_keypair():
    d = secrets.randbelow(N - 1) + 1
    return d, encode_point(scalar_mult(d, G))


def ecdh(private_scalar, public_raw):
    shared = scalar_mult(private_scalar, decode_point(public_raw))
    return shared[0].to_bytes(32, "big")


def ecdsa_verify_p256(public_raw, message, signature):
    """ES256: signature is r||s (64 bytes), SHA-256 of the message."""
    if len(signature) != 64:
        return False
    r, s = int.from_bytes(signature[:32], "big"), int.from_bytes(signature[32:], "big")
    if not (1 <= r < N and 1 <= s < N):
        return False
    z = int.from_bytes(hashlib.sha256(message).digest(), "big")
    w = pow(s, -1, N)
    pt = point_add(scalar_mult(z * w % N, G), scalar_mult(r * w % N, decode_point(public_raw)))
    return pt is not None and pt[0] % N == r


# ---------------------------------------------------------------- HKDF

def hkdf_extract(salt, ikm):
    return hmac.new(salt, ikm, hashlib.sha256).digest()


def hkdf_expand(prk, info, length):
    out, t, i = b"", b"", 1
    while len(out) < length:
        t = hmac.new(prk, t + info + bytes([i]), hashlib.sha256).digest()
        out += t
        i += 1
    return out[:length]


# ---------------------------------------------------------------- AES-128

SBOX = [0] * 256


def _init_sbox():
    p = q = 1
    while True:
        p = p ^ ((p << 1) & 0xFF) ^ (0x1B if p & 0x80 else 0)
        q ^= q << 1
        q ^= q << 2
        q ^= q << 4
        q &= 0xFF
        if q & 0x80:
            q ^= 0x09
        x = q ^ ((q << 1) | (q >> 7)) ^ ((q << 2) | (q >> 6)) ^ ((q << 3) | (q >> 5)) ^ ((q << 4) | (q >> 4))
        SBOX[p] = (x ^ 0x63) & 0xFF
        if p == 1:
            break
    SBOX[0] = 0x63


_init_sbox()


def _xtime(a):
    return ((a << 1) ^ 0x1B) & 0xFF if a & 0x80 else a << 1


def _expand_key(key):
    rcon = 1
    w = [list(key[i:i + 4]) for i in range(0, 16, 4)]
    for i in range(4, 44):
        t = list(w[i - 1])
        if i % 4 == 0:
            t = t[1:] + t[:1]
            t = [SBOX[b] for b in t]
            t[0] ^= rcon
            rcon = _xtime(rcon)
        w.append([w[i - 4][j] ^ t[j] for j in range(4)])
    return [sum(w[r * 4:r * 4 + 4], []) for r in range(11)]


def aes128_encrypt_block(round_keys, block):
    s = [b ^ k for b, k in zip(block, round_keys[0])]
    for rnd in range(1, 11):
        s = [SBOX[b] for b in s]
        # ShiftRows (state is column-major: index = col*4 + row)
        s = [s[((c + r) % 4) * 4 + r] for c in range(4) for r in range(4)]
        if rnd != 10:
            t = []
            for c in range(4):
                a = s[c * 4:c * 4 + 4]
                x = a[0] ^ a[1] ^ a[2] ^ a[3]
                t += [a[i] ^ x ^ _xtime(a[i] ^ a[(i + 1) % 4]) for i in range(4)]
            s = t
        s = [b ^ k for b, k in zip(s, round_keys[rnd])]
    return bytes(s)


# ---------------------------------------------------------------- GCM

def _gf_mult(x, y):
    R = 0xE1000000000000000000000000000000
    z, v = 0, y
    for i in range(127, -1, -1):
        if (x >> i) & 1:
            z ^= v
        v = (v >> 1) ^ R if v & 1 else v >> 1
    return z


def _ghash(h, data):
    y = 0
    for i in range(0, len(data), 16):
        block = data[i:i + 16].ljust(16, b"\x00")
        y = _gf_mult(y ^ int.from_bytes(block, "big"), h)
    return y


def aes128gcm_decrypt(key, nonce, ciphertext_and_tag, aad=b""):
    if len(ciphertext_and_tag) < 16 or len(nonce) != 12:
        raise ValueError("bad GCM input")
    rk = _expand_key(key)
    ct, tag = ciphertext_and_tag[:-16], ciphertext_and_tag[-16:]
    h = int.from_bytes(aes128_encrypt_block(rk, bytes(16)), "big")
    j0 = nonce + b"\x00\x00\x00\x01"
    lengths = struct.pack(">QQ", len(aad) * 8, len(ct) * 8)
    pad = lambda b: b + b"\x00" * (-len(b) % 16)  # noqa: E731
    s = _ghash(h, pad(aad) + pad(ct) + lengths)
    expected = (s ^ int.from_bytes(aes128_encrypt_block(rk, j0), "big")).to_bytes(16, "big")
    if not hmac.compare_digest(expected, tag):
        raise ValueError("GCM tag mismatch")
    out = bytearray()
    counter = int.from_bytes(j0[12:], "big")
    for i in range(0, len(ct), 16):
        counter = (counter + 1) & 0xFFFFFFFF
        ks = aes128_encrypt_block(rk, nonce + counter.to_bytes(4, "big"))
        out += bytes(a ^ b for a, b in zip(ct[i:i + 16], ks))
    return bytes(out)


# ---------------------------------------------------------------- RFC 8291


def webpush_decrypt(body, ua_private, ua_public, auth_secret):
    """Decrypts an RFC 8291 aes128gcm message body; returns the plaintext."""
    if len(body) < 21:
        raise ValueError("body too short")
    salt, rs, idlen = body[:16], struct.unpack(">I", body[16:20])[0], body[20]
    as_public = body[21:21 + idlen]
    if idlen != 65 or rs < 18:
        raise ValueError("unexpected header (idlen %d, rs %d)" % (idlen, rs))
    records = body[21 + idlen:]
    ecdh_secret = ecdh(ua_private, as_public)
    key_info = b"WebPush: info\x00" + ua_public + as_public
    ikm = hkdf_expand(hkdf_extract(auth_secret, ecdh_secret), key_info, 32)
    prk = hkdf_extract(salt, ikm)
    cek = hkdf_expand(prk, b"Content-Encoding: aes128gcm\x00", 16)
    nonce = hkdf_expand(prk, b"Content-Encoding: nonce\x00", 12)
    out = b""
    seq = 0
    for i in range(0, len(records), rs):
        record = records[i:i + rs]
        seq_nonce = (int.from_bytes(nonce, "big") ^ seq).to_bytes(12, "big")
        plain = aes128gcm_decrypt(cek, seq_nonce, record).rstrip(b"\x00")
        last = i + rs >= len(records)
        if not plain or plain[-1] != (2 if last else 1):
            raise ValueError("bad padding delimiter in record %d" % seq)
        out += plain[:-1]
        seq += 1
    return out


# ---------------------------------------------------------------- VAPID


def parse_vapid_header(value):
    """'vapid t=<jwt>, k=<key>' -> (jwt, key)."""
    if not value or not value.lower().startswith("vapid "):
        raise ValueError("not a vapid authorization")
    parts = dict(p.strip().split("=", 1) for p in value[6:].split(","))
    return parts["t"], parts["k"]


def verify_vapid_jwt(jwt, public_key_b64):
    """Verifies an ES256 JWT; returns (header, claims) or raises."""
    head, claims, sig = jwt.split(".")
    if not ecdsa_verify_p256(b64u_dec(public_key_b64), (head + "." + claims).encode(), b64u_dec(sig)):
        raise ValueError("VAPID JWT signature does not verify")
    return json.loads(b64u_dec(head)), json.loads(b64u_dec(claims))


# ---------------------------------------------------------------- self-test

RFC8291_A = {
    "plaintext": "V2hlbiBJIGdyb3cgdXAsIEkgd2FudCB0byBiZSBhIHdhdGVybWVsb24",
    "ua_private": "q1dXpw3UpT5VOmu_cf_v6ih07Aems3njxI-JWgLcM94",
    "ua_public": "BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4",
    "as_private": "yfWPiYE-n46HLnH0KqZOF1fJJU3MYrct3AELtAQ-oRw",
    "auth": "BTBZMqHH6r4Tts7J_aSIgg",
    # header (86 octets) and ciphertext, base64url-encoded separately as in the RFC
    "header": "DGv6ra1nlYgDCS1FRnbzlwAAEABBBP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInm"
              "YWAmS6TlzAC8wEqKK6PBru3jl7A8",
    "ciphertext": "8pfeW0KbunFT06SuDKoJH9Ql87S1QUrdirN6GcG7sFz1y1sqLgVi1VhjVkHsUoEsbI_0LpXMuGvnzQ",
}


def self_test():
    v = RFC8291_A
    ua_d = int.from_bytes(b64u_dec(v["ua_private"]), "big")
    ua_pub = b64u_dec(v["ua_public"])
    assert encode_point(scalar_mult(ua_d, G)) == ua_pub, "P-256 public key derivation"
    # FIPS-197 C.1 AES-128 known answer
    assert aes128_encrypt_block(_expand_key(bytes(range(16))), bytes.fromhex(
        "00112233445566778899aabbccddeeff")).hex() == "69c4e0d86a7b0430d8cdb78070b4c55a", "AES-128"
    plain = webpush_decrypt(b64u_dec(v["header"]) + b64u_dec(v["ciphertext"]), ua_d, ua_pub, b64u_dec(v["auth"]))
    assert plain == b64u_dec(v["plaintext"]), plain
    # ECDSA round trip with a locally made signature
    d = int.from_bytes(b64u_dec(v["as_private"]), "big")
    z = int.from_bytes(hashlib.sha256(b"msg").digest(), "big")
    k = secrets.randbelow(N - 1) + 1
    r = scalar_mult(k, G)[0] % N
    s = pow(k, -1, N) * (z + r * d) % N
    pub = encode_point(scalar_mult(d, G))
    sig = r.to_bytes(32, "big") + s.to_bytes(32, "big")
    assert ecdsa_verify_p256(pub, b"msg", sig)
    assert not ecdsa_verify_p256(pub, b"msh", sig)
    return plain.decode()


if __name__ == "__main__":
    print("webpush_crypto self-test OK: %r" % self_test())
