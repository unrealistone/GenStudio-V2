#!/usr/bin/env python3
"""Unit tests for tools/type_check.py."""
from __future__ import annotations

import sys
import tempfile
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import type_system as ts
import type_check as tc


class TestTypeCheck(unittest.TestCase):
    def test_valid_turkish_scene_passes(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            tdir = Path(tmp)
            self.assertEqual(ts.main(["--domain", "doc", "--mood", "cinematic", "--out-dir", str(tdir)]), 0)
            sdir = tdir / "scenes"
            sdir.mkdir()
            scene = sdir / "s01.html"
            scene.write_text(
                """<!DOCTYPE html>
<html lang="tr" data-duration="5" data-beat="hook">
<head>
  <link rel="stylesheet" href="../typography.css">
  <style>
    h1 { font-family: var(--font-display); font-size: 88px; line-height: 1.10; }
    p { font-family: var(--font-sans); font-size: 28px; line-height: 1.44; }
  </style>
</head>
<body><h1>Işığın Büküldüğü An</h1><p>Türkçe glifler sağlam.</p></body>
</html>
""",
                encoding="utf-8",
            )
            res = tc.check_scene_typography(scene)
            self.assertTrue(res["ok"], f"Expected PASS, got {res['errors']}")

    def test_bad_scene_fails_all_guards(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            tdir = Path(tmp)
            ts.main(["--domain", "news", "--mood", "urgent", "--out-dir", str(tdir)])
            scene = tdir / "bad.html"
            scene.write_text(
                """<!DOCTYPE html>
<html>
<head><style>
  h1 { font-family: 'Cinzel', serif; font-size: 12px; line-height: 0.85; }
  p { line-height: 24px; }
</style></head>
<body><h1>Şifre</h1></body>
</html>
""",
                encoding="utf-8",
            )
            res = tc.check_scene_typography(scene)
            self.assertFalse(res["ok"])
            joined = "\n".join(res["errors"])
            self.assertIn("missing-lang-tr", joined)
            self.assertIn("non-turkish-font", joined)
            self.assertIn("micro-font-size", joined)
            self.assertIn("turkish-diacritic-clip", joined)
            self.assertIn("line-height-unit", joined)


if __name__ == "__main__":
    unittest.main()
