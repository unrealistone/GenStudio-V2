#!/usr/bin/env python3
"""Unit tests for tools/color_palette.py."""
from __future__ import annotations

import json
import sys
import tempfile
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import color_palette as cp


class TestColorPalette(unittest.TestCase):
    def test_oklab_roundtrip(self) -> None:
        for hx in ("#141311", "#F2EDE4", "#2E6F9E", "#C84B31", "#3D8B6E"):
            L, C, h = cp.hex_to_oklch(hx)
            rt = cp.oklch_to_hex_clamped(L, C, h)
            r1, g1, b1 = cp.hex_to_srgb(hx)
            r2, g2, b2 = cp.hex_to_srgb(rt)
            self.assertLess(abs(r1 - r2) + abs(g1 - g2) + abs(b1 - b2), 0.02, f"Roundtrip drift for {hx} -> {rt}")

    def test_apca_known_pairs(self) -> None:
        # Pure black on white should be ~+106, white on black ~-107
        lc_pos = cp.apca_contrast("#000000", "#FFFFFF")
        lc_neg = cp.apca_contrast("#FFFFFF", "#000000")
        self.assertGreater(lc_pos, 100.0)
        self.assertLess(lc_neg, -100.0)
        # Sahi Warm Stone on Matte Basalt should have strong readability
        lc_sahi = abs(cp.apca_contrast("#F2EDE4", "#141311"))
        self.assertGreater(lc_sahi, 88.0)

    def test_dislike_mud_fix(self) -> None:
        # Dark olive/yellow-green mud must be lifted out of dislike zone
        L, C, h, fixed = cp.fix_dislike_mud(0.48, 0.11, 102.0)
        self.assertTrue(fixed)
        self.assertGreaterEqual(L, 0.70)

    def test_420_chroma_cap(self) -> None:
        # Pure neon red (#FF0000) passed as subject must be tamed to <= 0.205 chroma
        pal = cp.build_palette(domain="news", mood="urgent", subject_hex="#FF0000")
        self.assertTrue(pal["audit"]["all_gates_pass"])
        self.assertLessEqual(pal["audit"]["primary_chroma_oklch"], 0.21)

    def test_all_domains_pass_all_gates(self) -> None:
        for domain in cp.DOMAIN_PROFILES:
            for theme in ("dark", "light"):
                pal = cp.build_palette(domain=domain, mood="analytical", theme=theme)
                self.assertTrue(
                    pal["audit"]["all_gates_pass"],
                    f"Gate failed for domain={domain}, theme={theme}: {pal['audit']}",
                )
                # Ensure all 7 narrative beats exist
                for beat in ("hook", "context", "tension", "data", "quote", "resolution", "outro"):
                    self.assertIn(beat, pal["beats"])
                # Subtitle highlight must be readable on dark outline
                self.assertGreaterEqual(pal["subtitle_colors"]["apca_highlight_on_outline"], 65.0)

    def test_cli_writes_json_and_css(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            rc = cp.main(["--domain", "tech", "--mood", "cinematic", "--out-dir", tmp])
            self.assertEqual(rc, 0)
            js_path = Path(tmp) / "color_script.json"
            css_path = Path(tmp) / "palette.css"
            self.assertTrue(js_path.exists())
            self.assertTrue(css_path.exists())
            data = json.loads(js_path.read_text(encoding="utf-8"))
            css = css_path.read_text(encoding="utf-8")
            self.assertIn('[data-beat="hook"]', css)
            self.assertIn('[data-beat="tension"]', css)
            self.assertIn('[data-beat="outro"]', css)
            self.assertEqual(data["domain"], "tech")


if __name__ == "__main__":
    unittest.main()
