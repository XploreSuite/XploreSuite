# SPDX-License-Identifier: AGPL-3.0-only
"""Unit tests for tests/check-design-tokens.py. Run: python3 -I -m unittest discover -s tests -p 'test_check_design_tokens.py'"""
import contextlib
import importlib.util
import io
import os
import unittest

HERE = os.path.dirname(os.path.abspath(__file__))
_spec = importlib.util.spec_from_file_location("check_design_tokens", os.path.join(HERE, "check-design-tokens.py"))
dt = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(dt)


def scan(path, text):
    return [msg for _, msg in dt.scan_text(path, text)]


class Colours(unittest.TestCase):
    def test_hex_and_functions_in_css(self):
        hits = scan("web/a.css", ".x { color: #2563eb; background: rgba(0, 0, 0, 0.5); }\n")
        self.assertIn("colour literal #2563eb", hits)
        self.assertIn("colour literal rgba(...)", hits)

    def test_tokens_and_var_fallback_free_css_is_clean(self):
        self.assertEqual(scan("web/a.css", ".x { color: var(--xs-c-link); border-color: var(--color-border); }\n"), [])

    def test_named_colour_in_css_colour_property(self):
        self.assertIn("named colour white in color", scan("web/a.css", ".x { color: white; }\n"))

    def test_named_word_outside_colour_property_is_not_flagged(self):
        self.assertEqual(scan("web/a.css", ".x { white-space: nowrap; }\n"), [])

    def test_colour_mix_with_literal(self):
        self.assertIn("colour literal in color-mix()",
                      scan("web/a.css", ".x { background: color-mix(in srgb, red 10%, transparent); }\n"))
        self.assertEqual(scan("web/a.css", ".x { background: color-mix(in srgb, var(--xs-c-focus) 15%, transparent); }\n"), [])

    def test_hex_in_ts_only_inside_strings(self):
        self.assertEqual(scan("web/a.ts", "class A { #abc = 1; }\n"), [])
        self.assertIn("colour literal #abcdef", scan("web/a.ts", "const c = '#abcdef';\n"))

    def test_issue_numbers_are_not_colours(self):
        self.assertEqual(scan("web/a.ts", "const note = 'fixed in #123';\n"), [])

    def test_transparent_rgba_is_not_a_colour(self):
        self.assertEqual(scan("web/a.ts", "const clear = c === 'rgba(0, 0, 0, 0)';\n"), [])

    def test_comments_are_ignored(self):
        self.assertEqual(scan("web/a.css", "/* was #ffffff */\n.x { color: var(--xs-c-text); }\n"), [])
        self.assertEqual(scan("web/a.ts", "// was '#ffffff'\nconst a = 1;\n"), [])

    def test_tailwind_palette_and_arbitrary_classes(self):
        hits = scan("web/a.tsx", '<div className="bg-red-500 dark:text-gray-300/80 text-[#1a73e8] bg-white" />\n')
        self.assertIn("palette colour class bg-red-500", hits)
        self.assertIn("palette colour class dark:text-gray-300/80", hits)
        self.assertIn("palette colour class bg-white", hits)
        self.assertTrue(any(h.startswith("arbitrary colour class text-[#1a73e8]") for h in hits))

    def test_semantic_tailwind_classes_are_clean(self):
        self.assertEqual(scan("web/a.tsx", '<div className="bg-destructive text-success-foreground bg-warning-soft border-border" />\n'), [])

    def test_named_colour_in_jsx_and_style(self):
        self.assertIn("named colour black in fill=", scan("web/a.tsx", '<rect fill="black" />\n'))
        self.assertIn("named colour red in style color", scan("web/a.tsx", "<p style={{ color: 'red' }} />\n"))


class Fonts(unittest.TestCase):
    def test_font_stack_literal(self):
        hits = scan("web/a.css", '.x { font-family: "SF Mono", Monaco, monospace; }\n')
        self.assertEqual(len(hits), 1)
        self.assertTrue(hits[0].startswith("font-family"))

    def test_multi_line_font_stack(self):
        hits = scan("web/a.css", ".x {\n  font-family:\n    -apple-system, Arial,\n    sans-serif;\n}\n")
        self.assertEqual(len(hits), 1)

    def test_font_tokens_and_generics_are_clean(self):
        for v in ("var(--xs-font-ui)", "var(--font-mono)", "inherit", "monospace"):
            self.assertEqual(scan("web/a.css", f".x {{ font-family: {v}; }}\n"), [], v)

    def test_font_in_style_object_and_tailwind(self):
        self.assertTrue(scan("web/a.tsx", "<p style={{ fontFamily: 'Georgia, serif' }} />\n"))
        self.assertEqual(scan("web/a.tsx", "<p style={{ fontFamily: 'var(--xs-font-mono)' }} />\n"), [])
        self.assertEqual(scan("web/a.ts", "const s = { fontFamily: '' };\n"), [])
        self.assertTrue(scan("web/a.tsx", '<p className="font-[Georgia]" />\n'))


class Motion(unittest.TestCase):
    def test_duration_and_easing_literals(self):
        hits = scan("web/a.css", ".x { transition: opacity 0.2s ease-out; }\n")
        self.assertIn("duration literal 0.2s in transition", hits)
        self.assertIn("easing keyword ease-out in transition", hits)

    def test_tokens_are_clean(self):
        self.assertEqual(scan("web/a.css", ".x { animation: fade var(--xs-dur-base) var(--xs-ease-enter); }\n"), [])

    def test_instant_durations_are_not_motion(self):
        self.assertEqual(scan("web/a.css", ".x { transition-duration: 0.01ms; animation-delay: 0s; }\n"), [])

    def test_cubic_bezier(self):
        self.assertTrue(any("cubic-bezier" in h for h in scan("web/a.ts", "const e = 'cubic-bezier(.3,.5,.2,1)';\n")))

    def test_tailwind_durations(self):
        self.assertEqual(scan("web/a.tsx", '<div className="duration-200" />\n'), [])
        self.assertTrue(scan("web/a.tsx", '<div className="duration-[400ms]" />\n'))
        self.assertTrue(scan("web/a.tsx", '<div className="duration-400" />\n'))

    def test_motion_in_style_object(self):
        self.assertTrue(scan("web/a.tsx", "<p style={{ transition: 'opacity 300ms' }} />\n"))


class Allowlist(unittest.TestCase):
    def allow(self, *lines):
        return dt.Allow("tests/allow.txt", list(lines))

    def test_whole_file_line_and_pattern(self):
        a = self.allow("web/a.ts # data", "web/b.ts:3 # one line", "web/c.ts:/palette/ # by pattern")
        self.assertEqual(a.errors, [])
        self.assertTrue(a.match("web/a.ts", 10, "anything"))
        self.assertTrue(a.match("web/b.ts", 3, "x"))
        self.assertFalse(a.match("web/b.ts", 4, "x"))
        self.assertTrue(a.match("web/c.ts", 1, "const palette = '#fff'"))
        self.assertFalse(a.match("web/c.ts", 1, "const c = '#fff'"))

    def test_glob(self):
        a = self.allow("web/lib/demo/* # fixtures")
        self.assertTrue(a.match("web/lib/demo/fixtures/x.ts", 1, ""))
        self.assertFalse(a.match("web/lib/other.ts", 1, ""))

    def test_reason_is_required(self):
        a = self.allow("web/a.ts")
        self.assertEqual(len(a.errors), 1)
        self.assertIn("reason", a.errors[0])

    def test_protected_folders_are_refused(self):
        for p in ("web/admin/src/x.tsx", "web/components/xploresuite/x.tsx", "web/xploresuite/x.css",
                  "web/*", "web/ad*"):
            a = self.allow(f"{p} # no")
            self.assertEqual(len(a.errors), 1, p)
            self.assertEqual(a.entries, [], p)

    def test_comments_and_blank_lines(self):
        a = self.allow("# comment", "", "web/a.ts # ok")
        self.assertEqual((len(a.entries), a.errors), (1, []))

    def test_bad_regex(self):
        self.assertEqual(len(self.allow("web/a.ts:/([/ # broken").errors), 1)


class Walk(unittest.TestCase):
    def test_skips_library_generated_and_tests(self):
        w = dt.wanted
        self.assertFalse(w(os.path.join(dt.ROOT, "web/components/ui/button.tsx")))
        self.assertFalse(w(os.path.join(dt.ROOT, "web/app/xploresuite.css")))
        self.assertFalse(w(os.path.join(dt.ROOT, "web/lib/x.test.ts")))
        self.assertTrue(w(os.path.join(dt.ROOT, "web/lib/x.ts")))

    def test_generated_header(self):
        self.assertTrue(dt.is_generated("// GENERATED by tools/apply-brand.py\n"))
        self.assertFalse(dt.is_generated("// hand written\n"))


class Report(unittest.TestCase):
    def test_last_line_and_exit_code(self):
        out = io.StringIO()
        with contextlib.redirect_stdout(out):
            code = dt.main([os.path.join(dt.ROOT, "web", "app", "theme-inline.css")])
        last = out.getvalue().strip().split("\n")[-1]
        self.assertRegex(last, r"^design-tokens: \d+ violations, \d+ allowlisted$")
        self.assertEqual(code, 0 if last.startswith("design-tokens: 0 violations") else 1)


if __name__ == "__main__":
    unittest.main()
