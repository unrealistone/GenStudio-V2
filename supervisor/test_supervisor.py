"""Offline regression tests, including real HTTP, video and OS role separation."""
import io
import json
import os
from pathlib import Path
import shutil
import subprocess
import tempfile
import threading
import unittest
import zipfile

from controller import Job, Denied, canonical, handler, media_check, verify_release, has_go
from http.server import ThreadingHTTPServer
from worker import request

FFMPEG = shutil.which("ffmpeg")
FFPROBE = shutil.which("ffprobe")


def brief(**changes):
    return {"scope": "Test video", "genre": "short-form", "brand": "_template", "aspect": "9:16", "voice": True, "audio": True, "research": True, "extra_cost": 0, "max_attempts": 2, "min_seconds": 2, "max_seconds": 4, "references": [], **changes}


def plan():
    return {"genre": "short-form", "extra_cost": 0, "tools": [{"part": "render", "tool": "FFmpeg", "why": "actual local media", "cost_basis": "installed free tool", "alternatives": ["Blender"]}], "claims": [{"text": "Test claim", "sources": [{"url": "https://example.com/", "evidence": "fixture"}, {"url": "https://example.org/", "evidence": "fixture"}]}]}


def review(a, **changes):
    return {"input_sha256": a["input_sha256"], "verdict": "PASS", "issues": [], "checks": {k: {"verdict": "PASS", "evidence": "test fixture evidence"} for k in a["checks"]}, "visual_mode": "watched", "audio_mode": "listened", **changes}


class SupervisorTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.home = tempfile.TemporaryDirectory()
        cls.base = Path(cls.home.name)
        cls.media = cls.base / "good.mp4"
        cls.bad_media = cls.base / "low.mp4"
        cls.quiet_media = cls.base / "quiet.mp4"
        cls.silent_media = cls.base / "silent.mp4"
        if FFMPEG and FFPROBE:
            def ff(*args):
                subprocess.run([FFMPEG, "-v", "error", "-y", *map(str, args)], check=True, timeout=60)
            ff("-f", "lavfi", "-i", "color=c=black:s=1080x1920:r=5:d=3", "-f", "lavfi", "-i", "sine=frequency=440:sample_rate=48000:duration=3", "-af", "volume=8dB", "-c:v", "libx264", "-preset", "ultrafast", "-threads", "2", "-c:a", "aac", "-shortest", cls.media)
            ff("-i", cls.media, "-vf", "scale=360:640", "-c:v", "libx264", "-threads", "2", "-c:a", "copy", cls.bad_media)
            ff("-i", cls.media, "-c:v", "copy", "-af", "volume=-30dB", cls.quiet_media)
            ff("-i", cls.media, "-c:v", "copy", "-an", cls.silent_media)
        cls.archive = cls.base / "project.zip"
        with zipfile.ZipFile(cls.archive, "w") as z:
            z.writestr("editable/project.txt", "test fixture")

    @classmethod
    def tearDownClass(cls):
        cls.home.cleanup()

    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory(dir=self.base)
        self.root = Path(self.tmp.name)
        self.private = self.root / "private"
        self.private.mkdir()
        (self.private / "signing.key").write_bytes(os.urandom(32))
        self.dest = self.root / "released"
        self.job = None

    def tearDown(self):
        self.tmp.cleanup()

    def new(self, b=None, message="-go"):
        self.job = Job(self.private, b or brief(), message, self.dest, "rules", {}, FFMPEG, FFPROBE)
        return self.job

    def upload(self, role, name, obj, nonce=None):
        if isinstance(obj, Path):
            data = obj.read_bytes()
        elif isinstance(obj, bytes):
            data = obj
        else:
            data = canonical(obj)
        self.job.upload(role, nonce or self.job.nonce, name, io.BytesIO(data), len(data))

    def approve(self, **changes):
        a = self.job.assignment("reviewer")
        self.upload("reviewer", "review.json", review(a, **changes))
        self.job.advance("reviewer", self.job.nonce)

    def reach_production(self):
        j = self.job
        self.upload("producer", "plan.json", plan())
        j.advance("producer", j.nonce)
        self.approve()
        if j.stage == "script":
            self.upload("producer", "script.txt", b"Approved script fixture")
            j.advance("producer", j.nonce)
            self.approve()
        self.assertEqual(j.stage, "production")

    def produce(self, media):
        self.upload("producer", "video.mp4", media)
        self.upload("producer", "project.zip", self.archive)
        self.job.advance("producer", self.job.nonce)

    def test_go_before_creation(self):
        for text in ("", "BAŞLA", "GO nedir?", '"-go"', "`-go`", "--go"):
            with self.assertRaises(Denied):
                self.new(message=text)
        self.assertFalse((self.private / "jobs").exists())
        self.assertTrue(has_go("Yap -go."))
        self.assertTrue(has_go("GO"))

    def test_paid_or_wrong_genre_plan_never_approved(self):
        j = self.new()
        self.upload("producer", "plan.json", {**plan(), "extra_cost": 1})
        j.advance("producer", j.nonce)
        self.assertEqual(j.attempt, 2)
        self.assertEqual(j.role, "producer")
        self.upload("producer", "plan.json", {**plan(), "genre": "tutorial"})
        j.advance("producer", j.nonce)
        self.assertEqual(j.status, "blocked")
        self.assertFalse(self.dest.exists())

    def test_research_required(self):
        j = self.new()
        self.upload("producer", "plan.json", {**plan(), "claims": []})
        j.advance("producer", j.nonce)
        self.assertIn("research missing", str(j.history))

    def test_stage_and_identity_bypass(self):
        j = self.new()
        with self.assertRaises(Denied):
            self.upload("producer", "review.json", {})
        with self.assertRaises(Denied):
            self.upload("reviewer", "review.json", {})
        with self.assertRaises(Denied):
            self.upload("producer", "video.mp4", b"bad")
        with self.assertRaises(Denied):
            j.advance("producer", j.nonce)
        first = j.nonce
        self.upload("producer", "plan.json", plan())
        j.advance("producer", first)
        with self.assertRaises(Denied):
            self.upload("reviewer", "review.json", {}, nonce=first)
        with self.assertRaises(Denied):
            self.upload("producer", "review.json", {})
        self.assertFalse(self.dest.exists())

    def test_stale_review_and_unresolved_issues(self):
        j = self.new()
        self.upload("producer", "plan.json", plan())
        j.advance("producer", j.nonce)
        self.upload("reviewer", "review.json", review(j.assignment("reviewer"), input_sha256="old"))
        with self.assertRaises(Denied):
            j.advance("reviewer", j.nonce)
        self.assertEqual(j.role, "reviewer")
        self.assertFalse(self.dest.exists())

    def test_reviewer_failure_automatically_retries_and_stops(self):
        j = self.new()
        for _ in range(2):
            self.upload("producer", "plan.json", plan())
            j.advance("producer", j.nonce)
            self.approve(verdict="FAIL", issues=["scope mismatch"])
        self.assertEqual(j.status, "blocked")
        self.assertFalse(self.dest.exists())

    @unittest.skipUnless(FFMPEG and FFPROBE, "FFmpeg/FFprobe required")
    def test_actual_media_and_full_release(self):
        j = self.new()
        self.reach_production()
        self.produce(self.media)
        self.assertEqual(j.role, "reviewer")
        self.assertFalse(self.dest.exists())
        self.approve()
        self.assertEqual(j.status, "released")
        p = verify_release(self.private, self.dest)
        self.assertEqual(p["job"], j.id)
        self.assertEqual(p["metrics"]["width"], 1080)
        (self.dest / "video.mp4").write_bytes(b"tampered")
        with self.assertRaises(Denied):
            verify_release(self.private, self.dest)

    @unittest.skipUnless(FFMPEG and FFPROBE, "FFmpeg/FFprobe required")
    def test_real_bad_media_rejected(self):
        for media in (self.bad_media, self.quiet_media, self.silent_media):
            with self.subTest(media=media):
                with self.assertRaises(Denied):
                    media_check(media, brief(), FFMPEG, FFPROBE)
        fake = self.root / "fake.mp4"
        fake.write_bytes(b"not video")
        with self.assertRaises(Denied):
            media_check(fake, brief(), FFMPEG, FFPROBE)

    @unittest.skipUnless(FFMPEG and FFPROBE, "FFmpeg/FFprobe required")
    def test_transcript_cannot_pass_as_listening(self):
        j = self.new()
        self.reach_production()
        self.produce(self.media)
        with self.assertRaises(Denied):
            self.approve(audio_mode="transcript")
        self.assertFalse(self.dest.exists())

    @unittest.skipUnless(FFMPEG and FFPROBE, "FFmpeg/FFprobe required")
    def test_reference_cannot_be_omitted(self):
        j = self.new(brief(references=[str(self.media)]))
        self.reach_production()
        self.produce(self.media)
        with self.assertRaises(Denied):
            self.approve(reference_comparisons=[])
        self.assertFalse(self.dest.exists())

    @unittest.skipUnless(FFMPEG and FFPROBE, "FFmpeg/FFprobe required")
    def test_silent_route_does_not_force_script(self):
        j = self.new(brief(voice=False, audio=False, research=False))
        self.reach_production()
        self.produce(self.silent_media)
        self.approve(audio_mode="not-applicable")
        self.assertEqual(j.status, "released")
        self.assertNotIn("script.txt", verify_release(self.private, self.dest)["files"])

    def test_http_role_enforcement(self):
        j = self.new()
        tokens = {"producer": "producer-secret", "reviewer": "reviewer-secret"}
        server = ThreadingHTTPServer(("127.0.0.1", 0), handler(j, tokens))
        thread = threading.Thread(target=server.serve_forever, daemon=True)
        thread.start()
        try:
            port = server.server_address[1]
            prod = {"port": port, "token": tokens["producer"]}
            rev = {"port": port, "token": tokens["reviewer"]}
            a = request(prod, "GET", "/work")
            self.assertTrue(a["work"])
            self.assertFalse(request(rev, "GET", "/work")["work"])
            with self.assertRaises(RuntimeError):
                request({"port": port, "token": "wrong"}, "GET", "/work")
            data = canonical(plan())
            request(prod, "PUT", "/artifact/plan.json", a["nonce"], data, len(data))
            request(prod, "POST", "/submit", a["nonce"], b"", 0)
            r = request(rev, "GET", "/work")
            with self.assertRaises(RuntimeError):
                request(prod, "PUT", "/artifact/review.json", r["nonce"], b"{}", 2)
            with self.assertRaises(RuntimeError):
                request(rev, "GET", "/input/../signing.key", r["nonce"])
            data = canonical(review(r))
            request(rev, "PUT", "/artifact/review.json", r["nonce"], data, len(data))
            request(rev, "POST", "/submit", r["nonce"], b"", 0)
            self.assertEqual(j.stage, "script")
        finally:
            server.shutdown()
            server.server_close()
            thread.join()


if __name__ == "__main__":
    unittest.main(verbosity=2)
