#!/usr/bin/env python3
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import design_check


class DesignCheckTest(unittest.TestCase):
    def video(self, folder, source):
        out = Path(folder) / "v.mp4"
        subprocess.run(["ffmpeg", "-v", "error", "-y", "-f", "lavfi", "-i", source,
                        "-t", "8", "-pix_fmt", "yuv420p", str(out)], check=True)
        return out

    def test_held_slide_fails(self):
        with tempfile.TemporaryDirectory() as tmp:
            result = design_check.check(self.video(tmp, "color=c=gray:s=180x320:r=10"))
            self.assertFalse(result["ok"])

    def test_moving_picture_passes_and_writes_sheet(self):
        with tempfile.TemporaryDirectory() as tmp:
            sheet = Path(tmp) / "sheet.jpg"
            result = design_check.check(self.video(tmp, "testsrc2=s=180x320:r=10"), sheet)
            self.assertTrue(result["ok"], result)
            self.assertTrue(sheet.is_file())


if __name__ == "__main__":
    unittest.main()
