# SPDX-License-Identifier: AGPL-3.0-only
"""Tests for tools/brand_targets/_admin_messages.py (i18next -> ICU admin catalog).

    python3 -I -m unittest discover -s tools/tests -v

The ICU strings expected here are also what web/admin/i18n/__tests__/catalog.test.ts
renders through next-intl over the real catalog.
"""
import json
import os
import runpy
import unittest

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
M = runpy.run_path(os.path.join(ROOT, "tools", "brand_targets", "_admin_messages.py"))
to_icu, plural_to_icu, convert_tree = M["to_icu"], M["plural_to_icu"], M["convert_tree"]
extract_calls, build, ConvertError, rename = M["extract_calls"], M["build"], M["ConvertError"], M["rename"]
TOKENS = {"name": "XploreSuite", "products": {"admin": "XploreSuite Admin"}}


class Interpolation(unittest.TestCase):
    def test_placeholders(self):
        self.assertEqual(to_icu("Executing {{label}}..."), "Executing {label}...")
        self.assertEqual(to_icu("{{a}}{{ b }}"), "{a}{b}")

    def test_plain_text_untouched(self):
        self.assertEqual(to_icu("Don't show this again"), "Don't show this again")
        self.assertEqual(to_icu("a > b"), "a '>' b")

    def test_unsupported_syntax_is_an_error(self):
        with self.assertRaises(ConvertError):
            to_icu("{{value, number}}")
        with self.assertRaises(ConvertError):
            to_icu("see $t(other.key)")
        with self.assertRaises(ConvertError):
            to_icu(3)


class Escaping(unittest.TestCase):
    def test_literal_braces_and_tags_are_quoted(self):
        self.assertEqual(to_icu("use {braces}"), "use '{'braces'}'")
        self.assertEqual(to_icu("<b>bold</b>"), "'<'b'>'bold'<'/b'>'")
        self.assertEqual(to_icu("{}"), "'{}'")

    def test_apostrophe_before_a_placeholder_is_doubled(self):
        self.assertEqual(to_icu("'{{name}}'"), "''{name}'")

    def test_apostrophe_next_to_quoted_text(self):
        # ' then { : the apostrophe doubled, the brace quoted
        self.assertEqual(to_icu("it'{x"), "it'''{'x")
        # { then ' : the apostrophe goes inside the quote, doubled
        self.assertEqual(to_icu("{'x"), "'{'''x")

    def test_double_apostrophes(self):
        self.assertEqual(to_icu("a''b"), "a'''b")

    def test_hash_is_literal_outside_plural_and_quoted_inside(self):
        self.assertEqual(to_icu("item #{{n}}"), "item #{n}")
        self.assertEqual(plural_to_icu({"other": "#{{count}} done"}), "{count, plural, other {'#'{count} done}}")


class Plurals(unittest.TestCase):
    def test_forms_in_icu_order(self):
        self.assertEqual(
            plural_to_icu({"other": "{{count}} items", "one": "{{count}} item"}),
            "{count, plural, one {{count} item} other {{count} items}}",
        )

    def test_zero_is_exact_zero(self):
        self.assertEqual(
            plural_to_icu({"zero": "none", "one": "one", "other": "{{count}}"}),
            "{count, plural, =0 {none} one {one} other {{count}}}",
        )

    def test_other_is_required(self):
        with self.assertRaises(ConvertError):
            plural_to_icu({"one": "x"})

    def test_tree_folds_groups_and_keeps_nesting(self):
        tree = {"list": {"n_one": "{{count}} item", "n_other": "{{count}} items", "deep": {"x": "X"}}, "a_then": "T"}
        self.assertEqual(
            convert_tree(tree),
            {"a_then": "T", "list": {"deep": {"x": "X"}, "n": "{count, plural, one {{count} item} other {{count} items}}"}},
        )

    def test_group_clashing_with_a_message_is_an_error(self):
        with self.assertRaises(ConvertError):
            convert_tree({"n": "x", "n_one": "a", "n_other": "b"})


class Extraction(unittest.TestCase):
    def calls(self, src):
        return [(c["key"], c["default"], c["forms"], c["count"]) for c in extract_calls(src)]

    def test_call_shapes(self):
        src = """
          t('a.plain');
          t('a.def', 'Default {{x}}', { x });
          t("a.dq", "Don't");
          i18n.t('a.outside', 'Out');
          ctx.t('a.ctx', 'Ctx');
          t('a.opts', { defaultValue: 'D', count: n });
          t('a.forms', { ...spread, count, defaultValue_one: 'one', defaultValue_other: 'many {{count}}' });
          t(
            'a.multi',
            'Multi \\u2026 line',
            values,
          );
        """
        self.assertEqual(self.calls(src), [
            ("a.plain", None, {}, False),
            ("a.def", "Default {{x}}", {}, False),
            ("a.dq", "Don't", {}, False),
            ("a.outside", "Out", {}, False),
            ("a.ctx", "Ctx", {}, False),
            ("a.opts", "D", {}, True),
            ("a.forms", None, {"one": "one", "other": "many {{count}}"}, True),
            ("a.multi", "Multi … line", {}, False),
        ])

    def test_not_calls(self):
        src = "format('x'); split('y'); const t2 = 1; // t('in.comment', 'no')\n/* t('in.block') */ at('x')"
        self.assertEqual(self.calls(src), [])

    def test_dynamic_key_is_reported(self):
        self.assertEqual(self.calls("t(`a.${b}`); t(key)"), [(None, None, {}, False), (None, None, {}, False)])

    def test_template_literal_default(self):
        self.assertEqual(self.calls("t('k', `plain`)"), [("k", "plain", {}, False)])


class Build(unittest.TestCase):
    """build() over a small fake tree: upstream catalog + source defaults."""

    def setUp(self):
        self.root = os.path.join(ROOT, "build", "tmp", "admin-messages-test")
        os.makedirs(os.path.join(self.root, "web", "admin", "i18n"), exist_ok=True)
        os.makedirs(os.path.join(self.root, "web", "admin", "pages"), exist_ok=True)
        with open(os.path.join(self.root, "web", "admin", "i18n", "en.json"), "w") as f:
            json.dump({"app": {"title": "Stalwart WebUI", "n_one": "{{count}} item", "n_other": "{{count}} items"}}, f)

    def write_source(self, text):
        with open(os.path.join(self.root, "web", "admin", "pages", "Page.tsx"), "w") as f:
            f.write(text)

    def test_upstream_wins_and_defaults_fill_gaps(self):
        self.write_source("""
          t('app.title', 'Something else');
          t('app.n', '{{count}} things', { count });
          t('app.n_one', 'x', { count: 1 });
          t('new.welcome', 'Welcome to Stalwart, {{name}}', { name });
          t('new.p', { count, defaultValue_one: 'one', defaultValue_other: '{{count}} more' });
        """)
        rep = {}
        out = build(TOKENS, self.root, rep)
        self.assertEqual(out["app"]["title"], "XploreSuite Admin")
        self.assertEqual(out["app"]["n"], "{count, plural, one {{count} item} other {{count} items}}")
        self.assertEqual(out["new"]["welcome"], "Welcome to XploreSuite, {name}")
        self.assertEqual(out["new"]["p"], "{count, plural, one {one} other {{count} more}}")
        self.assertEqual(rep["missing"], [])
        self.assertEqual(rep["conflicts"], [])

    def test_missing_and_conflicting_defaults_are_reported(self):
        self.write_source("t('new.none'); t('new.x', 'A'); t('new.x', 'B'); t(dynamicKey);")
        rep = {}
        out = build(TOKENS, self.root, rep)
        self.assertEqual(out["new"]["x"], "A")
        self.assertEqual(len(rep["missing"]), 1)
        self.assertEqual(len(rep["conflicts"]), 1)
        self.assertEqual(len(rep["dynamic"]), 1)

    def test_key_under_a_message_is_an_error(self):
        self.write_source("t('app.title.sub', 'X');")
        with self.assertRaises(ConvertError):
            build(TOKENS, self.root)

    def test_rename_keeps_env_names(self):
        self.assertEqual(rename("Stalwart Logo; STALWART_RECOVERY_ADMIN; Stalwart", TOKENS),
                         "XploreSuite logo; STALWART_RECOVERY_ADMIN; XploreSuite")


class Reproducible(unittest.TestCase):
    def test_generated_file_is_current(self):
        with open(os.path.join(ROOT, "brand", "brand.json")) as f:
            tokens = json.load(f)
        with open(os.path.join(ROOT, M["OUTPUT"]), encoding="utf-8") as f:
            self.assertEqual(f.read(), M["render"](tokens), "run python3 -I tools/apply-brand.py webui")
        self.assertEqual(M["render"](tokens), M["render"](tokens))


if __name__ == "__main__":
    unittest.main()
