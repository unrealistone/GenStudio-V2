#!/usr/bin/env python3
"""Unit tests for tools/color_check.py."""
from __future__ import annotations

import sys
import tempfile
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import color_palette as cp
import color_check as cc


class TestColorCheck(unittest.TestCase):
    def test_valid_scene_passes(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            tdir = Path(tmp)
            self.assertEqual(cp.main(["--domain", "tech", "--mood", "analytical", "--out-dir", str(tdir)]), 0)
            scene_dir = tdir / "scenes"
            scene_dir.mkdir()
            scene = scene_dir / "s01_hook.html"
            scene.write_text(
                """<!DOCTYPE html>
<html data-duration="5" data-beat="hook">
<head>
  <link rel="stylesheet" href="../palette.css">
  <style>
    body { background-color: var(--beat-bg); color: var(--beat-headline); }
    .tag { color: var(--beat-accent); background-color: var(--beat-surface); }
  </style>
</head>
<body><h1>Sahi Teknoloji</h1><span class="tag">YENİ</span></body>
</html>
""",
                encoding="utf-8",
            )
            res = cc.check_scene(scene)
            self.assertTrue(res["ok"], f"Expected PASS, got errors: {res['errors']}")

    def test_rogue_hex_and_missing_beat_fail(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            tdir = Path(tmp)
            cp.main(["--domain", "news", "--mood", "urgent", "--out-dir", str(tdir)])
            scene = tdir / "bad.html"
            scene.write_text(
                """<!DOCTYPE html>
<html>
<head><style>
  body { background-color: #000000; color: #FFFFFF; }
  .neon { color: #FF0000; }
</style></head>
<body><h1>Test</h1></body>
</html>
""",
                encoding="utf-8",
            )
            res = cc.check_scene(scene)
            self.assertFalse(res["ok"])
            joined = "\n".join(res["errors"])
            self.assertIn("missing-data-beat", joined)
            self.assertIn("rogue-hex", joined)
            self.assertIn("oled-halation", joined)
            self.assertIn("chroma-420", joined)

    def test_missing_color_script_fails(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            scene = Path(tmp) / "orphan.html"
            scene.write_text('<html data-beat="hook"><body>hi</body></html>', encoding="utf-8")
            res = cc.check_scene(scene)
            self.assertFalse(res["ok"])
            self.assertTrue(any("no-color-script" in e for e in res["errors"]))


if __name__ == "__main__":
    unittest.main()
