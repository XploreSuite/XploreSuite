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
        self.assertIn('[class*="xs-"].hidden { display: none !important; }', css)
        self.assertNotIn('[class*="xs-"].flex {', css)
        for bp in ("desk", "sm", "md", "lg", "xl", "2xl"):
            self.assertIn(f"md\\:hidden".replace("md", bp), css)
            self.assertIn(f"max-{bp}\\:flex", css)

    def test_no_class_selector_starts_with_a_digit(self):
        # ".2xl\:hidden" is not valid CSS (Next's CSS parser rejects the whole stylesheet); it must be "\32 xl\:hidden"
        import re
        self.assertEqual([l for l in gen.build().splitlines() if re.search(r"\]\.\d", l)], [])
        self.assertIn('.\\32 xl\\:hidden', gen.build())


if __name__ == "__main__":
    unittest.main()
