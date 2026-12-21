#!/usr/bin/env python3
"""Unit tests for tools/type_system.py."""
from __future__ import annotations

import json
import sys
import tempfile
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import type_system as ts


class TestTypeSystem(unittest.TestCase):
    def test_scan_local_sahi_foundry_library(self) -> None:
        lib = ts.scan_foundry_library(ts.DEFAULT_FONTS_DIR)
        # Verify our 8 Turkish-verified local foundry families are detected cleanly
        for expected in (
            "GT Sectra",
            "Aeonik",
            "GT Pressura Mono",
            "PP Formula Condensed",
            "Optima Nova LT Pro",
            "Trajan Pro 3",
            "Futura PT",
            "FF DIN",
        ):
            self.assertIn(expected, lib, f"Expected folder {expected} in brands/sahi/fonts")
            self.assertTrue(lib[expected]["turkish_verified"], f"{expected} should be 12/12 Turkish verified")

    def test_all_domains_generate_css_and_json(self) -> None:
        for domain in ts.DOMAIN_GUEST_PREFS:
            with tempfile.TemporaryDirectory() as tmp:
                rc = ts.main(["--domain", domain, "--mood", "analytical", "--aspect", "9:16", "--out-dir", tmp])
                self.assertEqual(rc, 0)
                js = json.loads((Path(tmp) / "type_script.json").read_text(encoding="utf-8"))
                css = (Path(tmp) / "typography.css").read_text(encoding="utf-8")
                self.assertIn("@font-face", css)
                self.assertIn("--font-display", css)
                self.assertIn(".sahi-mask-line", css)
                self.assertGreaterEqual(len(js["active_families"]), 3)
                self.assertLessEqual(len(js["active_families"]), 4)

    def test_blocks_unverified_trial_guest(self) -> None:
        with self.assertRaises(ValueError):
            ts.build_type_script(domain="news", mood="urgent", guest="Cinzel")


if __name__ == "__main__":
    unittest.main()
