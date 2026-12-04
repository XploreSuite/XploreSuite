# SPDX-License-Identifier: AGPL-3.0-only
"""Unit tests for tests/check-ui-library-styles.py.
Run: python3 -I -m unittest discover -s tests -p 'test_check_ui_library_styles.py'"""
import importlib.util
import os
import unittest

HERE = os.path.dirname(os.path.abspath(__file__))
_spec = importlib.util.spec_from_file_location("check_ui_library_styles", os.path.join(HERE, "check-ui-library-styles.py"))
st = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(st)


def found(css):
    return [what for _, prop, value in st.declarations(css) for what in st.problems(prop, value)]


class Literals(unittest.TestCase):
    def test_colour_literals(self):
        self.assertEqual(found(".a { color: #fff; }"), ["hex colour"])
        self.assertEqual(found(".a { background: rgba(0, 0, 0, .4); }"), ["colour function"])
        self.assertEqual(found(".a { border: 1px solid white; }"), ["named colour"])

    def test_font_duration_radius(self):
        self.assertEqual(found(".a { font-family: Inter, sans-serif; }"), ["font family"])
        self.assertEqual(found(".a { font: 500 11px/1 Inter; }"), ["font shorthand"])
        self.assertEqual(found(".a { animation: xs-spin 700ms linear infinite; }"), ["duration"])
        self.assertEqual(found(".a { transition: opacity .2s; }"), ["duration"])
        self.assertEqual(found(".a { border-radius: 2px; }"), ["radius"])

    def test_tokens_and_shapes_pass(self):
        ok = """
        .a { color: var(--xs-c-text); background: transparent; border: 1px solid var(--xs-c-border); }
        .b { font: inherit; font-family: var(--xs-font-ui); font: 500 11px/1 var(--xs-font-ui); }
        .c { transition: width var(--xs-dur-slow) var(--xs-ease-standard), visibility 0s linear var(--xs-dur-slow); }
        .d { border-radius: 999px; border-radius: 50%; border-radius: 0; border-radius: max(0px, calc(var(--xs-r-control) - 2px)); }
        .e { animation: xs-spin var(--xs-loop-spin) linear infinite; }
        """
        self.assertEqual(found(ok), [])

    def test_custom_properties_and_comments_are_skipped(self):
        self.assertEqual(found(".a { --x: #fff; /* color: #000; */ }"), [])

    def test_opt_out_comment(self):
        import tempfile
        with tempfile.TemporaryDirectory() as root:
            d = os.path.join(root, st.LIB, "styles")
            os.makedirs(d)
            with open(os.path.join(d, "x.css"), "w") as f:
                f.write(".a { color: #fff; }\n.b { color: #000; } /* literal-ok: forced-colors swatch */\n")
            self.assertEqual(len(st.scan(root)), 1)

    def test_repo_is_clean(self):
        self.assertEqual(st.scan(os.path.dirname(HERE)), [])


if __name__ == "__main__":
    unittest.main()
