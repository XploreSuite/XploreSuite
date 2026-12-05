# SPDX-License-Identifier: AGPL-3.0-only
"""Unit tests for tests/brand_check.py (bundle scan). Run: python3 -I -m unittest discover -s tests -p 'test_brand_check.py'"""
import contextlib
import importlib.util
import io
import os
import tempfile
import unittest
import zipfile

HERE = os.path.dirname(os.path.abspath(__file__))
_spec = importlib.util.spec_from_file_location("brand_check", os.path.join(HERE, "brand_check.py"))
bc = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(bc)

OUR_SVG = '<svg xmlns="http://www.w3.org/2000/svg"><title>XploreSuite</title></svg>'


def scan_web_zip(members):
    """check_bundles over a web zip holding `members` ({name: text}); returns (status, findings)."""
    bc.RESULTS.clear()
    bc.FINDINGS.clear()
    with tempfile.TemporaryDirectory() as d:
        with zipfile.ZipFile(os.path.join(d, "xploresuite-web.zip"), "w") as zf:
            for name, text in members.items():
                zf.writestr(name, text)
        with contextlib.redirect_stdout(io.StringIO()):
            bc.check_bundles(d)
    web = [r for r in bc.RESULTS if r[1] == "web"]
    return web[0][2], list(bc.FINDINGS)


class MemberNames(unittest.TestCase):
    def test_upstream_named_file_with_our_content_is_a_finding(self):
        status, findings = scan_web_zip({"branding/Bulwark_Logo_Color.svg": OUR_SVG})
        self.assertEqual(status, "FAIL")
        self.assertTrue(any("Bulwark_Logo_Color.svg (member name)" in where for _, where, _ in findings), findings)

    def test_precompressed_copy_and_folder_are_findings_too(self):
        status, findings = scan_web_zip({"branding/Bulwark_Favicon.svg.br": "x", "stalwart-assets/": ""})
        self.assertEqual(status, "FAIL")
        wheres = " ".join(where for _, where, _ in findings)
        self.assertIn("Bulwark_Favicon.svg.br (member name)", wheres)
        self.assertIn("stalwart-assets/ (member name)", wheres)

    def test_our_names_are_clean(self):
        status, findings = scan_web_zip({"branding/xploresuite/lockup-light.svg": OUR_SVG,
                                         "branding/xploresuite/lockup-light.png": "png"})
        self.assertEqual((status, findings), ("PASS", []))

    def test_licence_files_keep_upstream_names(self):
        status, _ = scan_web_zip({"THIRD_PARTY_LICENSES": "Bulwark Webmail, AGPL-3.0"})
        self.assertEqual(status, "PASS")


def scan_config_tree(files):
    """check_config over a tree holding `files` ({relative path: text}); returns (status, findings)."""
    bc.RESULTS.clear()
    bc.FINDINGS.clear()
    with tempfile.TemporaryDirectory() as d:
        for rel, text in files.items():
            p = os.path.join(d, rel)
            os.makedirs(os.path.dirname(p), exist_ok=True)
            with open(p, "w", encoding="utf-8") as f:
                f.write(text)
        with contextlib.redirect_stdout(io.StringIO()):
            bc.check_config(d)
    return bc.RESULTS[0][2], list(bc.FINDINGS)


CREDITS = ('"credits": [{"name": "Bulwark Webmail", "role": "mail, calendar, contacts and files", '
           '"license": "AGPL-3.0-only", "url": "https://bulwarkmail.org/", "note": "upstream home page"}]')


class UpstreamHosts(unittest.TestCase):
    def test_config_file_naming_bulwarkmail_org_fails(self):
        status, findings = scan_config_tree({
            "web/next.config.ts": 'headers: [{ key: "X-Powered-By", value: "bulwarkmail.org" }]\n',
            "web/.env.example": "# LOGIN_WEBSITE_URL=https://example.com\n",
        })
        self.assertEqual(status, "FAIL")
        self.assertEqual([w for _, w, _ in findings], ["web/next.config.ts:1 (upstream host)"])

    def test_any_bulwark_subdomain_and_env_file_fail(self):
        status, findings = scan_config_tree({
            "web/.env.example": "x=1\n# EXTENSION_DIRECTORY_URL=https://extensions.bulwarkmail.org\n",
            "deploy/cluster/app.yaml": "relay: https://notifications.relay.bulwarkmail.org/api\n",
        })
        self.assertEqual(status, "FAIL")
        self.assertEqual(sorted(w for _, w, _ in findings),
                         ["deploy/cluster/app.yaml:1 (upstream host)", "web/.env.example:2 (upstream host)"])

    def test_local_env_file_reports_the_host_only(self):
        _, findings = scan_config_tree({"web/.env.local": "SECRET=abc123 URL=https://telemetry.bulwarkmail.org\n"})
        self.assertEqual(findings, [("config", "web/.env.local:1 (upstream host)", "telemetry.bulwarkmail.org")])

    def test_names_and_keys_that_are_not_hosts_pass(self):
        status, findings = scan_config_tree({
            "web/next.config.ts": 'const s = process.env.BULWARK_SOURCE_MAPS === "1"; bulwark.moveRecent;\n'
                                  '// credit: https://github.com/bulwarkmail/webmail\n',
        })
        self.assertEqual((status, findings), ("PASS", []))

    def test_response_header_naming_an_upstream_host_fails(self):
        bc.FINDINGS.clear()
        headers = "Content-Type: text/html\nX-Powered-By: bulwarkmail.org\nX-XploreSuite-Build: abc"
        self.assertEqual(bc.scan_hosts("live", "http GET / headers", headers), 1)
        self.assertEqual(bc.FINDINGS[0][1], "http GET / headers:2 (upstream host)")
        self.assertEqual(bc.scan_hosts("live", "http GET / headers", "Server: XploreSuite"), 0)

    def test_about_credits_text_passes(self):
        bc.FINDINGS.clear()
        self.assertEqual(bc.scan_hosts("bundles", "web:config.json", CREDITS), 0)
        status, findings = scan_config_tree({"web/brand.config.json": "{" + CREDITS + "}"})
        self.assertEqual((status, findings), ("PASS", []))
        # the same host outside the credit entry is not covered by it
        self.assertEqual(bc.scan_hosts("bundles", "web:config.json", CREDITS + ', "home": "https://bulwarkmail.org"'), 1)

    def test_licence_files_are_not_scanned(self):
        status, _ = scan_config_tree({"deploy/LICENSE.yaml": "https://bulwarkmail.org"})
        self.assertEqual(status, "PASS")

    def test_bundle_config_member_fails_on_a_host_the_code_allow_list_lets_through(self):
        status, findings = scan_web_zip({"config.json": '{"extensionDirectoryUrl": "https://extensions.bulwarkmail.org"}',
                                         "_headers": "/*\n  X-Powered-By: bulwarkmail.org\n"})
        self.assertEqual(status, "FAIL")
        self.assertEqual(sorted(w for _, w, _ in findings),
                         ["web:_headers:2 (upstream host)", "web:config.json:1 (upstream host)"])


def scan_ui_tree(files):
    """check_ui_sources over a tree holding `files`; returns (status, findings)."""
    bc.RESULTS.clear()
    bc.FINDINGS.clear()
    with tempfile.TemporaryDirectory() as d:
        for rel, text in files.items():
            p = os.path.join(d, rel)
            os.makedirs(os.path.dirname(p), exist_ok=True)
            with open(p, "w", encoding="utf-8") as f:
                f.write(text)
        with contextlib.redirect_stdout(io.StringIO()):
            bc.check_ui_sources(d)
    return bc.RESULTS[0][2], list(bc.FINDINGS)


class UiSourceStrings(unittest.TestCase):
    def test_docs_link_constant_fails(self):
        status, findings = scan_ui_tree({"web/components/admin/x.tsx":
                                         "// fine: https://bulwarkmail.org/docs\n"
                                         "const DOCS_URL = 'https://bulwarkmail.org/docs/guides/x';\n"})
        self.assertEqual(status, "FAIL")
        self.assertEqual([w for _, w, _ in findings], ["web/components/admin/x.tsx:2 (upstream host)"])

    def test_visible_hint_text_fails(self):
        status, _ = scan_ui_tree({"web/app/admin/m.tsx": '<F hint="extensions.bulwarkmail.org has it" />\n'})
        self.assertEqual(status, "FAIL")

    def test_comments_and_tests_pass(self):
        status, findings = scan_ui_tree({
            "web/app/a.ts": "/**\n * Contract: bulwarkmail.org/docs/x\n */\nconst u = 'https://example.com/x'; // bulwarkmail.org\n",
            "web/app/b.tsx": "<div>{/* see https://bulwarkmail.org */}</div>\n",
            "web/components/__tests__/c.test.tsx": "expect(x).toBe('https://bulwarkmail.org');\n",
        })
        self.assertEqual((status, findings), ("PASS", []))


if __name__ == "__main__":
    unittest.main()
