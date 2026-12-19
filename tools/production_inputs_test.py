import tempfile
import unittest
from pathlib import Path
from production_inputs import audio_settings, indexed_notes, AUDIO_SKILL


class InputsTest(unittest.TestCase):
    def test_existing_source_values(self):
        s = audio_settings()
        self.assertEqual(s["lufs"], "-14")
        self.assertEqual(s["peak"], "-1.5")
        self.assertEqual(s["export"], ["-c:a", "aac", "-b:a", "256k", "-ar", "48000", "-ac", "2"])

    def test_source_change_changes_real_parameters(self):
        with tempfile.TemporaryDirectory() as root:
            f = Path(root) / AUDIO_SKILL
            f.parent.mkdir(parents=True)
            f.write_text("`loudnorm` (-16 LUFS, -2 dBTP)\n`-c:a aac -b:a 192k -ar 48000 -ac 2`", encoding="utf8")
            self.assertEqual(audio_settings(root)["lufs"], "-16")
            self.assertIn("192k", audio_settings(root)["export"])

    def test_existing_index_no_unrelated_notes(self):
        index = "[[wiki/Video Üretimi/Ses Tasarımı/Gemini Türkçe telaffuz.md]]\n[[wiki/Video Üretimi/Motion Graphics/Gemini Türkçe animasyon.md]]\n[[wiki/Video Üretimi/Ses Tasarımı/Müzik düzenleme.md]]"
        actual = indexed_notes(index, "Gemini Türkçe telaffuz ile seslendirme", "audio")
        self.assertEqual(actual, ["wiki/Video Üretimi/Ses Tasarımı/Gemini Türkçe telaffuz.md"])
        self.assertEqual(indexed_notes(index, "Gemini Türkçe telaffuz", "audio", exclude=actual), [])

if __name__ == "__main__":
    unittest.main()
