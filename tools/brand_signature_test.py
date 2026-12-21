"""Real encoded-frame regression; no paid service or internet."""
from pathlib import Path
import tempfile
import subprocess
import unittest
from brand_signature import prepare, filter_for, verify


class SignatureTest(unittest.TestCase):
    def test_actual_frame_and_non_brand(self):
        root = Path(__file__).resolve().parents[1]
        with tempfile.TemporaryDirectory() as td:
            p = Path(td)
            for w, h in [(270, 480), (480, 270), (1080, 1920)]:
                spec = prepare(root, {'brand': 'sahi', 'kind': 'video'}, p, w, h, 2)
                video = p / 'signed.mp4'
                subprocess.run(['ffmpeg', '-v', 'error', '-y', '-filter_complex_threads', '1',
                                '-f', 'lavfi', '-i', f'color=c=blue:s={w}x{h}:r=30:d=2',
                                '-i', spec['file'], '-filter_complex', filter_for(spec, '0:v', 1),
                                '-map', '[branded]', '-t', '2', '-c:v', 'libx264', '-threads', '2',
                                '-pix_fmt', 'yuv420p', str(video)], check=True)
                self.assertTrue(verify(video, spec)['visible'])
            clean = p / 'clean.mp4'
            subprocess.run(['ffmpeg', '-v', 'error', '-y', '-f', 'lavfi', '-i',
                            'color=c=blue:s=1080x1920:r=30:d=2', '-c:v', 'libx264',
                            '-threads', '2', '-pix_fmt', 'yuv420p', str(clean)], check=True)
            with self.assertRaises(ValueError):
                verify(clean, spec)
            self.assertIsNone(prepare(root, {'brand': 'other', 'kind': 'video'}, p, 1080, 1920, 2))


if __name__ == '__main__':
    unittest.main()
