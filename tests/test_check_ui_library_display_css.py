# SPDX-License-Identifier: AGPL-3.0-only
"""web/components/ui/styles/display.css is generated: it must match its generator."""
import importlib.util
import os
import unittest

HERE = os.path.dirname(os.path.abspath(__file__))
GEN = os.path.join(HERE, "..", "web", "scripts", "build-ui-display-css.py")
_spec = importlib.util.spec_from_file_location("build_ui_display_css", GEN)
gen = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(gen)


class DisplayCss(unittest.TestCase):
    def test_file_matches_generator(self):
        with open(gen.OUT) as f:
            self.assertEqual(f.read(), gen.build(), "run web/scripts/build-ui-display-css.py")

    def test_only_hidden_unprefixed_and_every_breakpoint_variant(self):
        css = gen.build()
        self.assertIn('[class*="xs-"][class*="xs-"][class*="xs-"][class*="xs-"][class*="xs-"][class~="hidden"] { display: none; }', css)
        # An inline style.display (a toolbar's overflow pass) must beat these rules: never !important.
        self.assertNotIn("!important", css)
        self.assertNotIn('[class~="flex"]', css)
        for bp in ("desk", "sm", "md", "lg", "xl", "2xl"):
            self.assertIn(f'[class~="{bp}:hidden"]', css)
            self.assertIn(f'[class~="max-{bp}:flex"]', css)

    def test_position_utilities_win_unprefixed_and_per_breakpoint(self):
        css = gen.build()
        self.assertIn('[class*="xs-"][class*="xs-"][class*="xs-"][class*="xs-"][class*="xs-"][class~="absolute"] { position: absolute; }', css)
        self.assertIn('[class~="md:sticky"]', css)

    def test_no_escaped_class_selectors(self):
        # ".2xl\\:hidden" is invalid CSS (a class can't start with a digit) and made Next reject xs-ui.css;
        # escapes are fragile, so the generator matches attribute words only
        css = gen.build()
        self.assertNotIn("\\", css)
        self.assertNotRegex(css, r"\]\.[\w-]")


if __name__ == "__main__":
    unittest.main()
