# SPDX-License-Identifier: AGPL-3.0-only
"""The admin console's messages as namespace "admin" of the web app's next-intl catalog.

    python3 -I tools/brand_targets/_admin_messages.py           # print the catalog
    python3 -I tools/brand_targets/_admin_messages.py --report  # keys, defaults, conflicts

Run by the webui brand target (tools/apply-brand.py webui), which writes
web/locales/en/admin.json (so `apply-brand.py --check` flags it when stale). Built from:

  1. upstream's catalog web/admin/i18n/en.json and our own (OWN_CATALOGS: the ops pages'
     xs.en.json), with the product name replaced;
  2. every inline default in the admin source: t('key', 'Default {{x}}', {x}),
     t('key', {defaultValue, defaultValue_one, defaultValue_other, count, ...}) and
     i18n.t(...) - a key the upstream catalog lacks gets its default, so every key the
     source uses exists in the catalog (web/admin/i18n/__tests__ checks it with the
     TypeScript parser);

converted from i18next syntax to ICU message format:

  {{x}}                    -> {x}
  k_one / k_other / ...    -> k: "{count, plural, one {...} other {...}}"  (k_zero -> =0)
  literal { } < > (and # inside a plural branch) are quoted ('{'), an apostrophe is
  doubled where ICU would read it as the start of a quote.

The runtime (web/admin/i18n/index.tsx) maps a call for "k_one" onto "k" with its count.
Not a target of its own (the leading underscore keeps apply-brand.py from loading it).
"""
import json
import os
import re
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
ADMIN = "web/admin"
UPSTREAM_CATALOG = f"{ADMIN}/i18n/en.json"
# XploreSuite's own console strings (i18next form, like upstream's): merged over upstream's
# catalog before the source defaults; a key upstream already has is an error.
OWN_CATALOGS = (f"{ADMIN}/features/xsDashboard/xs.en.json",)
OUTPUT = "web/locales/en/admin.json"

PLURAL_SUFFIX = re.compile(r"^(.*)_(zero|one|two|few|many|other)$")
# i18next's plural suffixes in the order ICU expects them; "zero" is i18next's
# count === 0 form, which is "=0" in ICU (the locale's own "zero" category is rare).
PLURAL_ORDER = ["zero", "one", "two", "few", "many", "other"]
PLACEHOLDER = re.compile(r"\{\{\s*([A-Za-z_$][\w$]*)\s*\}\}")


class ConvertError(ValueError):
    pass


# --- product name (what tools/brand_targets/webui.py did for the old generated en.json) ---

def rename(value, tokens):
    name = tokens["name"]
    admin = tokens["products"]["admin"]
    value = value.replace("Stalwart WebUI", admin)
    value = re.sub(r"\bStalwart Logo\b", f"{name} logo", value)
    return re.sub(r"\bStalwart\b(?![_A-Z])", name, value)  # keeps STALWART_RECOVERY_ADMIN etc.


# --- ICU conversion ---

def _escape(text, in_plural):
    """Literal text as ICU: specials quoted, apostrophes doubled where ICU would read a quote."""
    specials = set("{}<>") | ({"#"} if in_plural else set())
    out = []
    i = 0
    while i < len(text):
        c = text[i]
        if c in specials:
            # One quoted run of specials (and apostrophes among them, doubled inside the quote).
            j = i
            while j < len(text) and (text[j] in specials or text[j] == "'"):
                j += 1
            out.append("'" + text[i:j].replace("'", "''") + "'")
            i = j
        elif c == "'":
            out.append("\x00")  # decided once the next output character is known
            i += 1
        else:
            out.append(c)
            i += 1
    return out


def _finish(pieces):
    """Resolve the apostrophe markers: an apostrophe followed by ', {, }, <, > or # must be
    doubled; elsewhere ICU keeps it as written. (A quoted run takes the apostrophes after it,
    so none follows a closing quote.)"""
    flat = "".join(pieces)
    out = []
    for i, c in enumerate(flat):
        if c != "\x00":
            out.append(c)
            continue
        nxt = flat[i + 1] if i + 1 < len(flat) else ""
        # The marker that follows is an apostrophe too, whatever it becomes.
        out.append("''" if nxt in ("\x00", "'", "{", "}", "<", ">", "#") else "'")
    return "".join(out)


def _convert_text(text, in_plural=False):
    pieces = []
    pos = 0
    for m in PLACEHOLDER.finditer(text):
        pieces.extend(_escape(text[pos:m.start()], in_plural))
        pieces.append("{" + m.group(1) + "}")
        pos = m.end()
    pieces.extend(_escape(text[pos:], in_plural))
    return pieces


def to_icu(text):
    """One i18next string (no plural forms) as an ICU message."""
    if not isinstance(text, str):
        raise ConvertError(f"not a string: {text!r}")
    rest = PLACEHOLDER.sub("", text)
    if "{{" in rest or "}}" in rest:
        raise ConvertError(f"unsupported interpolation (formats, nesting) in {text!r}")
    if "$t(" in text:
        raise ConvertError(f"i18next nesting $t(...) is not supported: {text!r}")
    return _finish(_convert_text(text))


def plural_to_icu(forms, var="count"):
    """i18next plural forms {"one": "...", "other": "..."} as one ICU plural message."""
    if "other" not in forms:
        raise ConvertError(f"plural forms without 'other': {sorted(forms)}")
    unknown = set(forms) - set(PLURAL_ORDER)
    if unknown:
        raise ConvertError(f"unknown plural forms {sorted(unknown)}")
    pieces = ["{" + var + ", plural,"]
    for form in PLURAL_ORDER:
        if form not in forms:
            continue
        text = forms[form]
        if not isinstance(text, str):
            raise ConvertError(f"plural form {form} is not a string: {text!r}")
        rest = PLACEHOLDER.sub("", text)
        if "{{" in rest or "}}" in rest:
            raise ConvertError(f"unsupported interpolation in {text!r}")
        selector = "=0" if form == "zero" else form
        pieces.append(" " + selector + " {")
        pieces.extend(_convert_text(text, in_plural=True))
        pieces.append("}")
    pieces.append("}")
    return _finish(pieces)


def convert_tree(tree):
    """A nested i18next catalog as a nested ICU catalog: plural key groups folded into one
    key, every string converted. Raises ConvertError on a key that is both a plural group
    and a plain message, or a string and an object."""
    out = {}
    groups = {}
    for key, value in tree.items():
        m = PLURAL_SUFFIX.match(key)
        if m and isinstance(value, str):
            groups.setdefault(m.group(1), {})[m.group(2)] = value
            continue
        if isinstance(value, dict):
            out[key] = convert_tree(value)
        else:
            out[key] = to_icu(value)
    for base, forms in groups.items():
        if base in out:
            raise ConvertError(f"key {base!r} is both a message and a plural group")
        out[base] = plural_to_icu(forms)
    return {k: out[k] for k in sorted(out)}


# --- defaults in the admin source ---

_STRING_ESCAPES = {"n": "\n", "t": "\t", "r": "\r", "b": "\b", "f": "\f", "v": "\v", "0": "\0"}


def _skip_ws(src, i):
    while i < len(src):
        if src[i].isspace():
            i += 1
        elif src.startswith("//", i):
            j = src.find("\n", i)
            i = len(src) if j < 0 else j + 1
        elif src.startswith("/*", i):
            j = src.find("*/", i + 2)
            i = len(src) if j < 0 else j + 2
        else:
            break
    return i


def _string(src, i):
    """A JS string literal at src[i] ('...', "..." or `...` without ${}): (value, end) or None."""
    if i >= len(src) or src[i] not in "'\"`":
        return None
    quote = src[i]
    i += 1
    out = []
    while i < len(src):
        c = src[i]
        if c == quote:
            return "".join(out), i + 1
        if c == "\\":
            n = src[i + 1]
            if n == "u":
                if src[i + 2] == "{":
                    end = src.index("}", i + 3)
                    out.append(chr(int(src[i + 3:end], 16)))
                    i = end + 1
                else:
                    out.append(chr(int(src[i + 2:i + 6], 16)))
                    i += 6
                continue
            if n == "x":
                out.append(chr(int(src[i + 2:i + 4], 16)))
                i += 4
                continue
            if n == "\n":  # line continuation
                i += 2
                continue
            out.append(_STRING_ESCAPES.get(n, n))
            i += 2
            continue
        if quote == "`" and src.startswith("${", i):
            return None  # a template with substitutions is not a literal
        if c == "\n" and quote != "`":
            return None
        out.append(c)
        i += 1
    return None


def _skip_expr(src, i):
    """Skip one argument expression (up to the , or ) that ends it at depth 0)."""
    depth = 0
    while i < len(src):
        i = _skip_ws(src, i)
        if i >= len(src):
            break
        c = src[i]
        if c in "'\"`":
            if c == "`":
                # a template: skip it, including ${...} substitutions
                i += 1
                while i < len(src) and src[i] != "`":
                    if src[i] == "\\":
                        i += 2
                    elif src.startswith("${", i):
                        i = _skip_expr_until(src, i + 2, "}")
                    else:
                        i += 1
                i += 1
                continue
            lit = _string(src, i)
            if lit is None:
                raise ConvertError(f"unterminated string at {i}")
            i = lit[1]
            continue
        if c in "([{":
            depth += 1
        elif c in ")]}":
            if depth == 0:
                return i
            depth -= 1
        elif c == "," and depth == 0:
            return i
        i += 1
    return i


def _skip_expr_until(src, i, closer):
    end = _skip_expr(src, i)
    while end < len(src) and src[end] == ",":
        end = _skip_expr(src, end + 1)
    if end >= len(src) or src[end] != closer:
        raise ConvertError(f"expected {closer!r} at {end}")
    return end + 1


def _object(src, i):
    """Top-level properties of an object literal at src[i]: {name: string-or-None}, end.
    Shorthand (`count`) and computed values map to None; spreads are skipped."""
    assert src[i] == "{"
    props = {}
    i += 1
    while True:
        i = _skip_ws(src, i)
        if i >= len(src):
            raise ConvertError("unterminated object")
        if src[i] == "}":
            return props, i + 1
        if src.startswith("...", i):
            i = _skip_expr(src, i + 3)
        else:
            lit = _string(src, i)
            if lit:
                name, i = lit
            else:
                m = re.compile(r"[A-Za-z_$][\w$]*").match(src, i)
                if not m:
                    raise ConvertError(f"unexpected {src[i:i + 20]!r} in an options object")
                name, i = m.group(0), m.end()
            i = _skip_ws(src, i)
            if i < len(src) and src[i] == ":":
                i = _skip_ws(src, i + 1)
                lit = _string(src, i)
                end = _skip_expr(src, i)
                props[name] = lit[0] if lit and _skip_ws(src, lit[1]) == end else None
                i = end
            else:
                props[name] = None
        i = _skip_ws(src, i)
        if i < len(src) and src[i] == ",":
            i += 1


def _in_comment(src, pos):
    """Whether pos is inside a /* */ comment or after // on its line (outside strings)."""
    opened = src.rfind("/*", 0, pos)
    if opened >= 0 and src.find("*/", opened + 2, pos) < 0:
        return True
    i = src.rfind("\n", 0, pos) + 1
    quote = None
    while i < pos:
        c = src[i]
        if quote:
            if c == "\\":
                i += 1
            elif c == quote:
                quote = None
        elif c in "'\"`":
            quote = c
        elif src.startswith("//", i):
            return True
        i += 1
    return False


CALL = re.compile(r"(?<![\w$.])(?:[A-Za-z_$][\w$]*\.)?t\(")  # t(, i18n.t(, ctx.t(


def _line(src, i):
    return src.count("\n", 0, i) + 1


def extract_calls(src, path="<src>"):
    """Every t(...) / i18n.t(...) call with a literal key: dicts {key, default, forms, line,
    count}. `default` is the plain default string, `forms` the defaultValue_<form> strings.
    A call whose key is not a literal is reported with key None."""
    calls = []
    for m in CALL.finditer(src):
        if _in_comment(src, m.start()):
            continue
        i = _skip_ws(src, m.end())
        lit = _string(src, i)
        call = {"key": None, "default": None, "forms": {}, "count": False, "line": _line(src, m.start()), "path": path}
        calls.append(call)
        if lit is None:
            continue
        call["key"], i = lit
        i = _skip_ws(src, i)
        args = []
        while i < len(src) and src[i] == ",":
            i = _skip_ws(src, i + 1)
            if i < len(src) and src[i] == ")":
                break
            lit = _string(src, i)
            if lit and _skip_ws(src, lit[1]) < len(src) and src[_skip_ws(src, lit[1])] in ",)":
                args.append(("string", lit[0]))
                i = _skip_ws(src, lit[1])
            elif src[i] == "{":
                props, i = _object(src, i)
                args.append(("object", props))
                i = _skip_ws(src, i)
            else:
                args.append(("expr", None))
                i = _skip_ws(src, _skip_expr(src, i))
        for kind, value in args:
            if kind == "string" and call["default"] is None:
                call["default"] = value
            elif kind == "object":
                if "count" in value:
                    call["count"] = True
                if value.get("defaultValue") and call["default"] is None:
                    call["default"] = value["defaultValue"]
                for name, text in value.items():
                    pm = re.match(r"^defaultValue_(zero|one|two|few|many|other)$", name)
                    if pm and text is not None:
                        call["forms"][pm.group(1)] = text
    return calls


def source_files(root=ROOT):
    base = os.path.join(root, ADMIN)
    out = []
    for dirpath, dirs, files in os.walk(base):
        dirs[:] = sorted(d for d in dirs if d not in ("node_modules", "__tests__") and not d.startswith("."))
        for name in sorted(files):
            if re.search(r"\.(ts|tsx)$", name) and not re.search(r"\.(test|spec)\.tsx?$", name) and not name.endswith(".d.ts"):
                out.append(os.path.join(dirpath, name))
    return out


def source_calls(root=ROOT):
    calls = []
    for path in source_files(root):
        rel = os.path.relpath(path, root)
        if rel.startswith(f"{ADMIN}/i18n/"):
            continue  # the runtime itself
        with open(path, encoding="utf-8") as f:
            calls.extend(extract_calls(f.read(), rel))
    return calls


# --- the catalog ---

def _get(tree, parts):
    for p in parts:
        if not isinstance(tree, dict) or p not in tree:
            return None
        tree = tree[p]
    return tree


def _set(tree, parts, value, where):
    for p in parts[:-1]:
        nxt = tree.setdefault(p, {})
        if not isinstance(nxt, dict):
            raise ConvertError(f"{where}: {'.'.join(parts)} sits under the message {p!r}")
        tree = nxt
    if isinstance(tree.get(parts[-1]), dict):
        raise ConvertError(f"{where}: {'.'.join(parts)} is a group of messages, not one")
    tree[parts[-1]] = value


def _has_message(tree, key):
    """The key, or its plural group (k_one, k_other, ...), is in the i18next tree."""
    parts = key.split(".")
    if isinstance(_get(tree, parts), str):
        return True
    m = PLURAL_SUFFIX.match(parts[-1])
    parent = _get(tree, parts[:-1]) if len(parts) > 1 else tree
    if not isinstance(parent, dict):
        return False
    if m:  # t('k_one') with k_one missing but some other form present
        return any(f"{m.group(1)}_{f}" in parent for f in PLURAL_ORDER)
    return any(f"{parts[-1]}_{f}" in parent for f in PLURAL_ORDER)


def build(tokens, root=ROOT, report=None):
    """The admin catalog (ICU, nested, keys sorted) as a dict."""
    with open(os.path.join(root, UPSTREAM_CATALOG), encoding="utf-8") as f:
        upstream = json.load(f)
    for rel in OWN_CATALOGS:
        with open(os.path.join(root, rel), encoding="utf-8") as f:
            own = json.load(f)
        clash = sorted(k for k in own if k in upstream)
        if clash:
            raise ConvertError(f"{rel}: keys also in upstream's catalog: {clash}")
        upstream.update(own)
    tree = json.loads(json.dumps(upstream))  # deep copy; source defaults are added to it
    added, conflicts, missing, dynamic = [], [], [], []
    seen_defaults = {}
    for call in source_calls(root):
        where = f"{call['path']}:{call['line']}"
        key = call["key"]
        if key is None:
            dynamic.append(where)
            continue
        if _has_message(upstream, key):
            continue
        parts = key.split(".")
        entries = []
        if call["forms"]:
            entries = [(parts[:-1] + [f"{parts[-1]}_{form}"], text) for form, text in call["forms"].items()]
            if call["default"] is not None and "other" not in call["forms"]:
                entries.append((parts[:-1] + [f"{parts[-1]}_other"], call["default"]))
        elif call["default"] is not None:
            entries = [(parts, call["default"])]
        else:
            missing.append(f"{where}: {key}")
            continue
        for path, text in entries:
            dotted = ".".join(path)
            if dotted in seen_defaults:
                if seen_defaults[dotted][0] != text:
                    conflicts.append(f"{dotted}: {seen_defaults[dotted][1]} {seen_defaults[dotted][0]!r} vs {where} {text!r}")
                continue
            seen_defaults[dotted] = (text, where)
            _set(tree, path, text, where)
            added.append(dotted)

    def fix(v):
        if isinstance(v, dict):
            return {k: fix(x) for k, x in v.items()}
        return rename(v, tokens)

    catalog = convert_tree(fix(tree))
    if report is not None:
        report.update(added=added, conflicts=conflicts, missing=missing, dynamic=dynamic)
    return catalog


def render(tokens, root=ROOT):
    return json.dumps(build(tokens, root), ensure_ascii=False, indent=2) + "\n"


def apply(ctx):
    ctx.write(OUTPUT, render(ctx.tokens, ctx.root))


def _tokens(root=ROOT):
    with open(os.path.join(root, "brand", "brand.json"), encoding="utf-8") as f:
        return json.load(f)


if __name__ == "__main__":
    if "--report" in sys.argv[1:]:
        rep = {}
        build(_tokens(), report=rep)
        for name in ("added", "conflicts", "missing", "dynamic"):
            print(f"{name}: {len(rep[name])}")
            for line in rep[name]:
                print("  " + line)
    else:
        sys.stdout.write(render(_tokens()))
