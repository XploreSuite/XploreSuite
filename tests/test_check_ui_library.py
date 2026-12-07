# SPDX-License-Identifier: AGPL-3.0-only
"""Unit tests for tests/check-ui-library.py. Run: python3 -I -m unittest discover -s tests -p 'test_check_ui_library.py'"""
import contextlib
import importlib.util
import io
import json
import os
import unittest

HERE = os.path.dirname(os.path.abspath(__file__))
_spec = importlib.util.spec_from_file_location("check_ui_library", os.path.join(HERE, "check-ui-library.py"))
ui = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(ui)


def scan(path, text):
    return [(rule, detail) for _, rule, _, detail in ui.scan_text(path, text)]


def rules(path, text):
    return [r for r, _ in scan(path, text)]


def run_main(argv, files, allow=(), strict=()):
    out = io.StringIO()
    with contextlib.redirect_stdout(out), contextlib.redirect_stderr(io.StringIO()):
        rc = ui.main(argv, files=files, allow_lines=list(allow), strict_lines=list(strict))
    return rc, out.getvalue()


class RawElement(unittest.TestCase):
    def test_styled_raw_button_input_select_textarea_dialog(self):
        for tag in ("button", "input", "select", "textarea", "dialog"):
            hits = scan("web/components/email/a.tsx", f'const A = () => <{tag} className="px-2" />;\n')
            self.assertIn("raw-element", [r for r, _ in hits], tag)
            self.assertTrue(any(f"<{tag}>" in d for _, d in hits))

    def test_style_attribute_counts_as_styling(self):
        self.assertIn("raw-element", rules("web/a.tsx", "const A = () => <button style={{ width: 4 }}>x</button>;\n"))

    def test_unstyled_raw_element_is_not_flagged(self):
        self.assertNotIn("raw-element", rules("web/a.tsx", 'const A = () => <button type="button" onClick={f}>x</button>;\n'))

    def test_multiline_tag_and_nested_jsx_in_attribute(self):
        code = 'const A = () => (\n  <button\n    type="button"\n    className="flex"\n  >x</button>\n);\n'
        self.assertEqual([(l, r) for l, r, _, _ in ui.scan_text("web/a.tsx", code) if r == "raw-element"], [(2, "raw-element")])
        # a className on a child element inside an attribute is not the button's own
        nested = 'const A = () => <button icon={<Icon className="size-4" />}>x</button>;\n'
        self.assertNotIn("raw-element", rules("web/a.tsx", nested))

    def test_hidden_inputs_are_not_flagged(self):
        self.assertNotIn("raw-element", rules("web/a.tsx", '<input type="hidden" className="x" />\n'))
        self.assertNotIn("raw-element", rules("web/a.tsx", '<input type="file" className="hidden" />\n'))
        self.assertNotIn("raw-element", rules("web/a.tsx", '<input type="checkbox" className="peer sr-only" />\n'))

    def test_role_containers(self):
        for role in ("dialog", "menu", "listbox", "alertdialog"):
            self.assertIn("raw-element", rules("web/a.tsx", f'<div role="{role}" className="p-2">x</div>\n'), role)
        self.assertNotIn("raw-element", rules("web/a.tsx", '<div role="group" className="p-2">x</div>\n'))
        # a library component with a role is fine
        self.assertNotIn("raw-element", rules("web/a.tsx", '<DialogContent role="dialog" className="p-2">x</DialogContent>\n'))

    def test_comparisons_comments_and_strings_are_not_tags(self):
        self.assertNotIn("raw-element", rules("web/a.tsx", "if (a<button) x();\n// <button className=\"x\">\n"))
        self.assertNotIn("raw-element", rules("web/a.tsx", "const s = '<button className=\"x\">';\n"))

    def test_regex_literal_quotes_do_not_derail_the_lexer(self):
        code = 'const q = `[a="${v.replace(/"/g, \'\\\\"\')}"]`;\nconst A = () => <button className="flex">x</button>;\n'
        self.assertIn("raw-element", rules("web/a.tsx", code))

    def test_third_party_primitives(self):
        hits = scan("web/components/mail/a.tsx", 'import * as Popover from "@radix-ui/react-popover";\nimport { Command } from "cmdk";\n')
        self.assertEqual([r for r, _ in hits], ["raw-element", "raw-element"])
        self.assertIn("raw-element", rules("web/a.ts", "const X = require('sonner');\n"))
        self.assertIn("raw-element", rules("web/admin/a.tsx", "import { LineChart } from 'recharts';\n"))
        # the library may use them; the icon set may use Tabler
        self.assertEqual(rules("web/components/ui/popover.tsx", 'import * as P from "@radix-ui/react-popover";\n'), [])
        self.assertEqual(rules("web/components/icons/index.ts", 'export * from "@tabler/icons-react";\n'), [])
        self.assertIn("raw-element", rules("web/components/mail/a.tsx", 'import { IconX } from "@tabler/icons-react";\n'))
        # utilities that draw nothing are not primitives
        self.assertEqual(rules("web/a.ts", 'import { clsx } from "clsx";\nimport { twMerge } from "tailwind-merge";\n'), [])

    def test_office_html_raw_controls(self):
        self.assertIn("raw-element", rules("office/www/index.html", '<body><button class="btn">x</button></body>\n'))
        self.assertNotIn("raw-element", rules("office/www/index.html", '<body><button class="xs-btn" data-variant="primary">x</button></body>\n'))


class OwnLook(unittest.TestCase):
    def test_tailwind_look_kinds(self):
        (rule, detail), = [h for h in scan("web/a.tsx", '<div className="bg-muted text-foreground text-sm font-medium rounded-md shadow-sm ring-1 outline-none transition-colors duration-150 backdrop-blur border-border" />\n') if h[0] == "own-look"]
        for part in ("colour(bg-muted text-foreground border-border)", "font(text-sm font-medium)", "radius(rounded-md)",
                     "shadow(shadow-sm)", "ring(ring-1)", "outline(outline-none)", "motion(transition-colors duration-150)",
                     "effect(backdrop-blur)"):
            self.assertIn(part, detail)

    def test_identifier_values_are_not_class_lists(self):
        self.assertEqual(rules("web/components/mail/a.tsx", '<Dialog testId="placeholder-fill" />\n'), [])
        self.assertEqual(rules("web/components/mail/a.tsx", '<b data-toolbar-item="text-color" />\n'), [])
        self.assertEqual(rules("web/components/mail/a.tsx", 'const o = { id: "bg-red-500", key: "text-blue-600" };\n'), [])
        self.assertIn("own-look", rules("web/components/mail/a.tsx", '<div className="placeholder-red-500" />\n'))

    def test_layout_utilities_are_allowed(self):
        code = ('<div className="flex grid items-center justify-between gap-2 p-4 px-2 mt-1 w-full h-8 size-4 min-w-0 '
                'max-w-md absolute inset-0 z-10 overflow-hidden truncate text-left text-center text-ellipsis text-wrap '
                'text-nowrap leading-tight tracking-wide opacity-50 cursor-pointer border border-t-2 border-dashed '
                'divide-y uppercase italic underline sr-only hover:opacity-100 md:flex-row xs-row stroke-2 fill-current '
                'bg-cover bg-center bg-no-repeat text-inherit bg-transparent border-transparent" />\n')
        # own-look allows every one of them (layout-clash judges xs-row's own padding/gap separately)
        self.assertEqual([h for h in scan("web/a.tsx", code) if h[0] != "layout-clash"], [])

    def test_variants_and_arbitrary_values(self):
        detail = scan("web/a.tsx", '<p className="md:hover:bg-accent/50 data-[state=open]:text-[#1a73e8] text-[13px] [&>svg]:rounded-sm" />\n')[0][1]
        self.assertIn("md:hover:bg-accent/50", detail)
        self.assertIn("data-[state=open]:text-[#1a73e8]", detail)
        self.assertIn("font(text-[13px])", detail)
        self.assertIn("[&>svg]:rounded-sm", detail)

    def test_cn_cva_constants_and_templates(self):
        self.assertTrue(scan("web/a.tsx", 'const c = cn("flex", active && "bg-primary", x);\n'))
        self.assertTrue(scan("web/a.ts", 'export const CHIP_CLASS = "inline-flex rounded-full px-2";\n'))
        self.assertTrue(scan("web/a.tsx", "const c = `flex ${on ? 'gap-2' : ''} text-muted-foreground`;\n"))
        self.assertTrue(scan("web/a.ts", 'const v = cva("inline-flex", { variants: { tone: { danger: "text-destructive" } } });\n'))

    def test_bare_words_and_prose_are_not_class_lists(self):
        self.assertEqual(scan("web/a.ts", 'const buttons = "rounded";\nconst s = "Delete the rounded border now";\n'), [])
        self.assertEqual(scan("web/a.ts", 'const csp = ["font-src", "default-src"];\nconst props = "font-size font-weight";\n'), [])
        self.assertEqual(scan("web/a.ts", 'const a = "text-anchor";\nconst b = "stroke-dasharray";\nconst c = "border-box";\n'), [])
        self.assertEqual(scan("web/a.ts", 'const d = "delay-500ms";\nimport x from "text-sm";\n'), [])
        # a bare word inside a class context is a class
        self.assertTrue(scan("web/a.tsx", '<div className="rounded" />\n'))

    def test_style_objects(self):
        hits = scan("web/a.tsx", "<div style={{ color: 'red', width: 10, '--xs-swatch': c, borderRadius: 4, background: cal.color }} />\n")
        details = [d for _, d in hits]
        self.assertTrue(any(d.startswith("style color:") for d in details))
        self.assertTrue(any(d.startswith("style borderRadius:") for d in details))
        self.assertTrue(any(d.startswith("style background: cal.color") for d in details))
        self.assertFalse(any("width" in d or "--xs-swatch" in d for d in details))
        self.assertEqual(scan("web/a.tsx", "<div style={{ transition: 'none', color: 'inherit', background: 'transparent' }} />\n"), [])
        self.assertTrue(scan("web/a.ts", "const s: CSSProperties = { boxShadow: '0 1px 2px x' };\n"))

    def test_dom_style_writes(self):
        self.assertTrue(scan("office/www/main.ts", "bar.style.background = '#1a5fd6';\n"))
        self.assertEqual(scan("office/www/main.ts", "bar.style.width = '100%';\nbar.style.transition = 'none';\n"), [])
        self.assertTrue(scan("web/a.ts", "el.style.setProperty('font-size', px);\n"))
        self.assertTrue(scan("web/a.ts", "el.style.cssText = 'position:fixed;color:#000';\n"))

    def test_css_files(self):
        css = (".a { color: var(--xs-c-text); padding: 4px; }\n.b { border-radius: 6px; box-shadow: none; }\n"
               ":root { --brand: #fff; }\n.c { transition: opacity 150ms ease; font-weight: inherit; }\n/* color: red */\n")
        got = [(l, d) for l, r, _, d in ui.scan_text("web/app/x.css", css)]
        self.assertEqual(got, [(1, "color: var(--xs-c-text)"), (2, "border-radius: 6px"), (4, "transition: opacity 150ms ease")])

    def test_office_html_style_block_and_inline_style(self):
        html = '<html><head><style>\n#s { color: #555; display: flex; }\n</style></head>\n<body><div style="background: #fff; width: 1px"></div></body></html>\n'
        got = [(l, d) for l, r, _, d in ui.scan_text("office/www/index.html", html)]
        self.assertEqual(got, [(2, "color: #555"), (4, "style background: #fff")])

    def test_comments_are_ignored(self):
        self.assertEqual(scan("web/a.tsx", '// <div className="bg-red-500" />\n/* "rounded-md" */\nconst a = 1;\n'), [])


class UpstreamImports(unittest.TestCase):
    def test_listed_modules_and_names(self):
        hits = scan("web/components/settings/a.tsx", "import { SettingsSection, ToggleSwitch } from './settings-section';\n")
        self.assertEqual([r for r, _ in hits], ["upstream-ui-import"])
        self.assertIn("ToggleSwitch", hits[0][1])
        self.assertIn("ui/switch", hits[0][1])
        self.assertEqual(scan("web/components/settings/a.tsx", "import { SettingsSection } from '@/components/settings/settings-section';\n"), [])
        self.assertEqual(rules("web/admin/x.tsx", "import { LoadingFallback } from '@admin/components/common/LoadingFallback';\n"),
                         ["upstream-ui-import"])
        self.assertEqual(rules("web/admin/x.tsx", "import { Badge } from '@/components/admin/badge';\n"), ["upstream-ui-import"])
        self.assertEqual(rules("web/components/plugins/x.tsx", "const k = await import('@/lib/plugin-sandbox/ui-kit');\n"),
                         ["upstream-ui-import"])

    def test_a_module_importing_its_own_parts_is_not_flagged(self):
        self.assertEqual(scan("web/lib/plugin-sandbox/ui-kit/components.tsx", "import { kitString } from './kit-strings';\n"), [])

    def test_attic_imports(self):
        self.assertEqual(rules("web/components/a.tsx", "import { OldButton } from '@/attic/old-button';\n"), ["upstream-ui-import"])


class Areas(unittest.TestCase):
    def test_prefixes(self):
        cases = {"web/components/email/a.tsx": "mail", "web/app/(main)/[locale]/mail/page.tsx": "mail",
                 "web/components/calendar/a.tsx": "calendar", "web/app/(main)/[locale]/tasks/page.tsx": "calendar",
                 "web/components/contacts/a.tsx": "contacts", "web/components/files/a.tsx": "files",
                 "web/components/files/wopi-editor.tsx": "office", "office/www/main.ts": "office",
                 "web/components/settings/a.tsx": "settings", "web/admin/components/x.tsx": "admin",
                 "web/app/(main)/admin/_pages/policy.tsx": "admin", "web/components/admin/badge.tsx": "admin",
                 "web/admin/features/xsDashboard/a.tsx": "dashboard", "web/app/(main)/[locale]/login/page.tsx": "auth",
                 "web/app/(main)/setup/page.tsx": "setup", "web/admin/components/bootstrap/BootstrapWizard.tsx": "setup",
                 "web/components/layout/sidebar.tsx": "layout", "web/lib/utils.ts": "shared"}
        for path, area in cases.items():
            self.assertEqual(ui.area_of(path), area, path)


class Files(unittest.TestCase):
    def test_wanted(self):
        self.assertTrue(ui.wanted("web/components/email/a.tsx"))
        self.assertTrue(ui.wanted("office/www/main.ts"))
        self.assertTrue(ui.wanted("office/www/index.html"))
        for p in ("web/components/ui/button.tsx", "web/components/email/__tests__/a.tsx", "web/a.test.tsx",
                  "web/node_modules/x/a.ts", "web/public/a.css", "web/scripts/a.ts", "web/e2e/a.ts",
                  "office/www/xploresuite/xs-shell.js", "office/www/xploresuite/xs-tokens.css", "office/www/test/a.ts",
                  "web/app/page.html", "web/types.d.ts", "web/lib/x.generated.ts"):
            self.assertFalse(ui.wanted(p), p)


class Allowlist(unittest.TestCase):
    def test_entries_and_reasons(self):
        a = ui.Allow("tests/ui-library-allowlist.txt", lines=[
            "web/lib/a.ts # data", "web/lib/b.ts:3 # data", "web/lib/c.ts:/swatch/ # data", "web/lib/d.ts",
            "web/admin/x.tsx # no", "web/a*/x.tsx # glob into admin"])
        self.assertEqual(len(a.entries), 3)
        self.assertEqual(len(a.errors), 3)  # missing reason, web/admin, glob reaching web/admin
        self.assertTrue(a.match("web/lib/a.ts", 9, ""))
        self.assertTrue(a.match("web/lib/b.ts", 3, ""))
        self.assertFalse(a.match("web/lib/b.ts", 4, ""))
        self.assertTrue(a.match("web/lib/c.ts", 1, "style={{ swatch }}"))
        self.assertFalse(a.match("web/lib/c.ts", 1, "other"))

    def test_allowlisted_findings_and_unused_entries(self):
        files = {"web/lib/a.tsx": '<div className="bg-muted" />\n'}
        rc, out = run_main([], files, allow=["web/lib/a.tsx # data colour", "web/lib/gone.tsx # converted"])
        self.assertEqual(rc, 0)
        self.assertIn("ui-library: 0 offenders, 1 allowlisted", out)
        self.assertIn("unused allowlist entry web/lib/gone.tsx", out)

    def test_broken_allowlist_fails(self):
        rc, out = run_main([], {"web/lib/a.tsx": "const a = 1;\n"}, allow=["web/admin/x.tsx # not allowed"])
        self.assertEqual(rc, 1)
        self.assertIn("may not be allowlisted", out)


class Modes(unittest.TestCase):
    FILES = {"web/components/email/a.tsx": '<div className="rounded-md" />\n<button className="flex">x</button>\n',
             "web/components/calendar/b.tsx": "const a = 1;\n"}

    def test_report_only_passes_and_prints_every_offender(self):
        rc, out = run_main([], self.FILES)
        self.assertEqual(rc, 0)
        self.assertIn("web/components/email/a.tsx:1: own-look: radius(rounded-md)", out)
        self.assertIn("web/components/email/a.tsx:2: raw-element: <button>", out)
        self.assertIn("ui-library: 2 offenders, 0 allowlisted, 0 in strict areas", out)

    def test_strict_area_with_offenders_fails(self):
        rc, out = run_main(["--strict", "mail"], self.FILES)
        self.assertEqual(rc, 1)
        self.assertIn("[STRICT]", out)
        self.assertIn("2 in strict areas", out)

    def test_clean_strict_area_passes(self):
        rc, _ = run_main(["--strict", "calendar"], self.FILES)
        self.assertEqual(rc, 0)
        rc, _ = run_main([], self.FILES, strict=["# migrated", "calendar"])
        self.assertEqual(rc, 0)

    def test_strict_file(self):
        rc, _ = run_main([], self.FILES, strict=["mail  # migrated 2026-12"])
        self.assertEqual(rc, 1)
        rc, out = run_main([], self.FILES, strict=["mial"])
        self.assertEqual(rc, 1)
        self.assertIn("unknown area", out)

    def test_bad_arguments(self):
        rc, _ = run_main(["--strict", "nope"], self.FILES)
        self.assertEqual(rc, 2)
        rc, _ = run_main(["--bogus"], self.FILES)
        self.assertEqual(rc, 2)

    def test_summary_prints_counts_only(self):
        rc, out = run_main(["--summary"], self.FILES)
        self.assertEqual(rc, 0)
        self.assertNotIn("a.tsx:1:", out)
        self.assertRegex(out, r"mail\s+1\s+1\s+0\s+0\s+0\s+2")

    def test_json_report(self):
        path = os.path.join(ui.ROOT, "build", "test-ui-library", "report.json")
        os.makedirs(os.path.dirname(path), exist_ok=True)
        rc, _ = run_main(["--json", path], self.FILES)
        self.assertEqual(rc, 0)
        with open(path, encoding="utf-8") as f:
            rep = json.load(f)
        self.assertEqual(rep["totals"]["offenders"], 2)
        self.assertEqual(rep["totals"]["by_area"]["mail"], 2)
        self.assertEqual(rep["files"][0]["path"], "web/components/email/a.tsx")
        self.assertEqual({o["rule"] for o in rep["offenders"]}, {"own-look", "raw-element"})


if __name__ == "__main__":
    unittest.main()


class DisplayClash(unittest.TestCase):
    """(d) a library element's show/hide that display.css (or the library's own display) overrules."""

    def clash(self, jsx, path="web/components/calendar/a.tsx", head=""):
        return [d for r, d in scan(path, head + "const A = () => " + jsx + ";\n") if r == "display-clash"]

    def test_hidden_with_a_container_query_show_never_shows(self):
        hits = self.clash('<span className="xs-ev-meta hidden @min-[5.5rem]:inline">x</span>')
        self.assertEqual(len(hits), 1)
        self.assertIn("@min-[5.5rem]:inline", hits[0])

    def test_breakpoint_hide_with_a_container_show_never_shows(self):
        # the reader toolbar labels before this rule: sm:hidden is restated, the container show is not
        self.assertEqual(len(self.clash('<span className="xs-reader-tb-label sm:hidden sm:@[30rem]/reader-toolbar:inline">x</span>')), 1)

    def test_stacked_and_custom_variant_shows_never_show(self):
        self.assertEqual(len(self.clash('<span className="xs-ic hidden desk:max-lg:block" />')), 1)
        self.assertEqual(len(self.clash('<span className="xs-sep hidden boot-pro-split:block" />')), 1)
        self.assertEqual(len(self.clash('<div className={cn("xs-pane flex", "max-desk:hidden max-desk:boot-open:flex")} />')), 1)

    def test_custom_hide_beside_a_breakpoint_show_never_hides(self):
        hits = self.clash('<div className="xs-pane hidden lg:flex lg:boot-cal-collapsed:hidden" />')
        self.assertEqual(len(hits), 1)
        self.assertIn("lg:boot-cal-collapsed:hidden", hits[0])

    def test_custom_hide_on_a_class_that_sets_display_never_hides(self):
        self.assertEqual(len(self.clash('<kbd className="xs-kbd pointer-coarse:hidden">/</kbd>')), 1)
        # .xs-pane sets no display: Tailwind's own utilities decide, nothing is overruled
        self.assertEqual(self.clash('<div className="xs-pane border-b desk:mv:hidden" />'), [])

    def test_restated_variants_and_plain_elements_pass(self):
        self.assertEqual(self.clash('<span className="xs-ev-meta hidden md:inline max-desk:hidden">x</span>'), [])
        self.assertEqual(self.clash('<span className="hidden @min-[5.5rem]:inline"><span className="xs-ev-meta">x</span></span>'), [])
        self.assertEqual(self.clash('<span className="xs-ev-meta">x</span>'), [])

    def test_library_components_by_their_root_class(self):
        head = 'import { AppSurface } from "@/components/ui/app-surface";\nimport { Button } from "@/components/ui/button";\n'
        self.assertEqual(self.clash('<AppSurface className="flex-shrink-0 empty:hidden" />', head=head), [])
        self.assertEqual(len(self.clash('<Button className="pointer-coarse:hidden">x</Button>', head=head)), 1)
        self.assertEqual(len(self.clash('<Button className="hidden group-hover:inline-flex">x</Button>', head=head)), 1)

    def test_the_library_itself_is_not_scanned(self):
        self.assertEqual(self.clash('<kbd className="xs-kbd pointer-coarse:hidden">/</kbd>', path="web/components/ui/a.tsx"), [])

    def test_self_test_event_card_before_64336ac8(self):
        # the calendar tiles' time, place and calendar-name lines that never showed (after-shots, 6 Dec)
        with open(os.path.join(HERE, "fixtures", "display-clash", "event-card.before-64336ac8.tsx"), encoding="utf-8") as f:
            text = f.read()
        lines = sorted(line for line, rule, _, _ in ui.scan_text("web/components/calendar/event-card.tsx", text) if rule == "display-clash")
        self.assertEqual(lines, [366, 369, 375, 417, 421, 427, 487, 494, 504])

    def test_counts_toward_a_strict_area(self):
        files = {"web/components/calendar/a.tsx": 'const A = () => <span className="xs-ev-small hidden @min-[4rem]:block">x</span>;\n'}
        rc, out = run_main([], files, strict=["calendar"])
        self.assertEqual(rc, 1)
        self.assertIn("display-clash", out)
        self.assertIn("[STRICT]", out)


class PathArguments(unittest.TestCase):
    """A path from another folder used to resolve under the repo root only, find nothing, and report a
    clean 0 (F3, 07 Dec): it is now taken from the current folder too, and a missing path is an error."""

    def test_a_path_relative_to_the_current_folder_is_scanned(self):
        old = os.getcwd()
        try:
            os.chdir(os.path.join(ui.ROOT, "web", "components", "files"))
            self.assertEqual(ui.resolve_target("eml-preview.tsx"),
                             os.path.join(ui.ROOT, "web", "components", "files", "eml-preview.tsx"))
        finally:
            os.chdir(old)

    def test_a_repo_relative_path_still_resolves_from_anywhere(self):
        self.assertEqual(ui.resolve_target("web/components/files"), os.path.join(ui.ROOT, "web", "components", "files"))

    def test_a_missing_path_is_an_error_not_a_clean_scan(self):
        self.assertIsNone(ui.resolve_target("web/components/files/no-such-file.tsx"))
        import io, contextlib
        err = io.StringIO()
        with contextlib.redirect_stderr(err), contextlib.redirect_stdout(io.StringIO()):
            code = ui.main(["web/components/files/no-such-file.tsx"])
        self.assertEqual(code, 2)
        self.assertIn("no such file", err.getvalue())


class LayoutClash(unittest.TestCase):
    """(e) a layout utility on a library element whose own unlayered library CSS sets that property."""

    HEAD = ('import { DividedList } from "@/components/ui/divided-list";\n'
            'import { Button } from "@/components/ui/button";\n'
            'import { IconButton } from "@/components/ui/icon-button";\n'
            'import { Avatar } from "@/components/ui/avatar";\n')

    def clash(self, jsx, path="web/components/contacts/a.tsx", head=None):
        return [d for r, d in scan(path, (self.HEAD if head is None else head) + "const A = () => " + jsx + ";\n")
                if r == "layout-clash"]

    def test_map_is_read_from_the_library_css(self):
        lib = ui.library_layout_classes()
        self.assertIn("padding-s", lib["xs-divided"])
        self.assertIn("gap-col", lib["xs-btn"])
        # rules in @layer components (.xs-avatar sizes) are layered: utilities beat them, not counted
        self.assertNotIn("width", lib.get("xs-avatar", {}))

    def test_padding_under_a_library_padding_reset(self):
        hits = self.clash('<DividedList as="div" bare className="px-6">x</DividedList>')
        self.assertEqual(len(hits), 1)
        self.assertIn("px-6 loses to .xs-divided { padding }", hits[0])
        self.assertIn("wrapper", hits[0])

    def test_any_variant_counts_and_both_sides_are_named(self):
        hits = self.clash('<Button className="sm:gap-3 md:px-4">x</Button>')
        self.assertEqual(sorted(h.split()[1] for h in hits), ["md:px-4", "sm:gap-3"])
        self.assertTrue(all(".xs-btn" in h for h in hits))

    def test_classname_of_jsx_in_a_prop_is_not_the_tags_own(self):
        # task-modal.tsx: <Field label={<span className="... gap-1.5">}> — the span's gap, not Field's
        head = 'import { Field } from "@/components/ui/field";\n'
        self.assertEqual(self.clash('<Field label={<span className="inline-flex items-center gap-1.5">P</span>}>x</Field>', head=head), [])
        # the tag's own className after such a prop still counts
        self.assertTrue(self.clash('<Field label={<span className="gap-1.5">P</span>} className="gap-3">x</Field>', head=head))

    def test_position_under_the_buttons_own_position(self):
        # a2e9f8f1: the calendar row menu's "absolute" lost to .xs-btn { position: relative }
        hits = self.clash('<IconButton label="More" className="absolute end-1 top-1/2">x</IconButton>')
        self.assertTrue(any(h.split()[1] == "absolute" and "{ position }" in h for h in hits), hits)
        # restating the library's own value is harmless
        self.assertEqual([h for h in self.clash('<Button className="relative">x</Button>') if "position" in h], [])

    def test_z_index_counts_only_where_the_library_sets_it(self):
        lib = ui.library_layout_classes()
        with_z = sorted(c for c, props in lib.items() if "z-index" in props)
        if with_z:
            c = with_z[0]
            want = lib[c]["z-index"][1]
            z = "z-30" if want != "30" else "z-40"
            self.assertTrue(self.clash(f'<div className="{c} {z}">x</div>'))
        self.assertEqual(self.clash('<div className="xs-divided z-30">x</div>'), [])

    def test_xs_class_on_a_plain_element(self):
        self.assertEqual(len(self.clash('<div className="xs-divided mx-2">x</div>')), 1)

    def test_component_resolved_where_it_puts_className(self):
        # IconButton may render .xs-icon-btn (width/height set) or a Button; Avatar forwards to AvatarFace,
        # whose sizes are layered (no clash)
        self.assertEqual(len(self.clash('<IconButton label="x" className="w-7">x</IconButton>')), 1)
        self.assertEqual(self.clash('<Avatar name="A" className="w-12 h-12" />'), [])

    def test_harmless_and_unrelated_utilities_pass(self):
        self.assertEqual(self.clash('<DividedList className="m-0 border-border space-y-2">x</DividedList>'), [])
        self.assertEqual(self.clash('<Button className="!px-2 gap-1.5">x</Button>'), [])  # important; restates 6px
        self.assertEqual(self.clash('<div className="px-6"><DividedList bare>x</DividedList></div>'), [])

    def test_the_library_itself_is_not_scanned(self):
        self.assertEqual(self.clash('<div className="xs-divided px-2">x</div>', path="web/components/ui/a.tsx"), [])

    def fixture_lines(self, name, path):
        with open(os.path.join(HERE, "fixtures", "layout-clash", name), encoding="utf-8") as f:
            text = f.read()
        return sorted({line for line, rule, _, _ in ui.scan_text(path, text) if rule == "layout-clash"})

    def test_self_test_contact_detail_before_bcecca1d(self):
        # the sections ran to the pane edge in K1's after shots (7 Dec): px-4/px-6 on the bare DividedList
        self.assertEqual(self.fixture_lines("contact-detail.before-bcecca1d.tsx", "web/components/contacts/contact-detail.tsx"), [255])

    def test_self_test_display_hours_controls_before_5ac8a8df(self):
        # the hidden-events pill was not centred: mx-auto under the grid button's margin
        self.assertEqual(self.fixture_lines("display-hours-controls.before-5ac8a8df.tsx", "web/components/calendar/display-hours-controls.tsx"), [26])

    def test_negative_fixture(self):
        self.assertEqual(self.fixture_lines("negative.tsx", "web/components/contacts/negative.tsx"), [])

    def test_counts_toward_a_strict_area(self):
        files = {"web/components/contacts/a.tsx": self.HEAD + 'const A = () => <DividedList className="px-6">x</DividedList>;\n'}
        rc, out = run_main([], files, strict=["contacts"])
        self.assertEqual(rc, 1)
        self.assertIn("layout-clash", out)
        self.assertIn("[STRICT]", out)
