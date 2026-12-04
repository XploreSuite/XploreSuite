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


if __name__ == "__main__":
    unittest.main()
