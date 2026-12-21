#!/usr/bin/env python3
"""Unit tests for tools/sahi_scene_check.py and script_check.py raw_read fix."""
from __future__ import annotations

import json
import sys
import tempfile
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import sahi_scene_check as ssc
import script_check as sc


class TestSahiSceneCheck(unittest.TestCase):
    def test_slop_slide_without_kit_fails(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            tdir = Path(tmp)
            (tdir / "color_script.json").write_text(json.dumps({"brand": "sahi"}), encoding="utf-8")
            sdir = tdir / "scenes"
            sdir.mkdir()
            bad = sdir / "s01.html"
            bad.write_text(
                '<html lang="tr" data-beat="hook"><body><div class="bg"><img></div><div class="hero">77%</div></body></html>',
                encoding="utf-8",
            )
            res = ssc.check_sahi_scene(bad)
            self.assertFalse(res["ok"])
            self.assertTrue(any("sahi-kit-unused" in e for e in res["errors"]))

    def test_kit_scene_passes(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            tdir = Path(tmp)
            (tdir / "color_script.json").write_text(json.dumps({"brand": "sahi"}), encoding="utf-8")
            sdir = tdir / "scenes"
            sdir.mkdir()
            good = sdir / "s01.html"
            good.write_text(
                '<html lang="tr" data-beat="hook"><script src="../sahi-canvas-kit.js"></script><script>SahiCanvasKit.drawBrushBand();</script></html>',
                encoding="utf-8",
            )
            res = ssc.check_sahi_scene(good)
            self.assertTrue(res["ok"], f"Expected PASS, got {res['errors']}")

    def test_labels_and_comments_are_not_kit_usage(self) -> None:
        raw = '<div class="sahi-mask-line"><img src="sahi-logo-v2.svg"></div>'
        raw += '<script>/* SahiCanvasKit.drawDiamond() */ const label = "sahiReel.trace()";</script>'
        self.assertEqual(ssc.kit_calls(raw), [])

    def test_repeated_beat_template_fails(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            tdir = Path(tmp)
            (tdir / "color_script.json").write_text(json.dumps({"brand": "sahi"}), encoding="utf-8")
            sdir = tdir / "scenes"
            sdir.mkdir()
            for i in range(3):
                (sdir / f"s0{i+1}.html").write_text(
                    '<html lang="tr" data-beat="context"><link rel="stylesheet" href="sahi-base.css"></html>',
                    encoding="utf-8",
                )
            res = ssc.check_sahi_scene(sdir / "s03.html")
            self.assertFalse(res["ok"])
            self.assertTrue(any("repeated-slide-template" in e for e in res["errors"]))

    def test_script_check_raw_read_preserves_json(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            f = Path(tmp) / "01_story_radio.json"
            payload = {"radio_cut_text": "Merhaba dünya.", "extra": 123}
            f.write_text(json.dumps(payload, ensure_ascii=False), encoding="utf-8")
            parsed = json.loads(sc.raw_read(str(f)))
            self.assertEqual(parsed["radio_cut_text"], "Merhaba dünya.")
            self.assertEqual(parsed["extra"], 123)
            # read() must still return plain text for prose checks
            self.assertEqual(sc.read(str(f)), "Merhaba dünya.")


if __name__ == "__main__":
    unittest.main()
