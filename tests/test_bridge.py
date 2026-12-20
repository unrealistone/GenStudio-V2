"""Offline tests for the Modal Drive/Gemini bridge (no network, no token, no spend).

Run:  python -m unittest tests.test_bridge -v      (from the repo root)
"""
import hashlib
import json
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path
from types import SimpleNamespace

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "tools"))
sys.path.insert(0, str(ROOT / "modal_app"))
import modal_bridge as mb  # noqa: E402

try:
    import genstudio_cloud as g
except Exception:  # modal SDK missing
    g = None

CALL = "3f1c2b6e-9a44-4a52-8d0e-0a1b2c3d4e5f"


def cp(rc=0, out=""):
    return SimpleNamespace(returncode=rc, stdout=out, stderr="")


def make_ctx(root, run=None, tts=None):
    calls = []

    def default_run(cmd, env=None, timeout=120):
        calls.append(cmd)
        if cmd[:2] == ["rclone", "cat"]:
            return cp(0, "OTHER=1\nGEMINI_API_KEY=\"fake-key-value\"\n")
        return cp(0, "a\nb\n")

    ctx = {"root": str(root), "run": run or default_run, "env": {}, "commit": lambda: None,
           "http_status": lambda key: 200, "tts": tts or (lambda *a: Path(a[-1]).write_bytes(b"RIFF....WAVE"))}
    return ctx, calls


@unittest.skipIf(g is None, "modal SDK kurulu degil")
class BridgeServer(unittest.TestCase):
    def test_refuses_unknown_op(self):
        self.assertFalse(g.bridge_dispatch({"op": "delete"}, make_ctx("/x")[0])["ok"])
        self.assertFalse(g.bridge_dispatch("x", make_ctx("/x")[0])["ok"])

    def test_path_guards(self):
        for bad in ("../x", "/abs", "GenStudio", "GenStudio/", "Other/x", "C:/x", "Projects/../x", "GenStudio/.env", "Obsidian/AI Brain/secret.md"):
            with self.assertRaises(ValueError, msg=bad):
                g.bridge_drive_path(bad)
        self.assertEqual(g.bridge_drive_path("GenStudio/Projects/a/b"), "GenStudio/Projects/a/b")
        for bad in ("exports/x", "bridge", "bridge/../x", "/bridge/x"):
            with self.assertRaises(ValueError, msg=bad):
                g.bridge_vol_path(bad)

    def test_ping_never_returns_key(self):
        ctx, _ = make_ctx("/x")
        r = g.bridge_dispatch({"op": "ping"}, ctx)
        self.assertTrue(r["ok"])
        self.assertEqual(r["gemini_http"], 200)
        self.assertNotIn("fake-key-value", json.dumps(r))

    def test_whole_genstudio_and_ai_brain_readable_but_never_secrets(self):
        self.assertEqual(g.bridge_drive_path("GenStudio/Library/x.mp3"), "GenStudio/Library/x.mp3")
        self.assertEqual(g.bridge_drive_path("Obsidian/AI Brain/wiki/Dizin.md"), "Obsidian/AI Brain/wiki/Dizin.md")
        self.assertEqual(g.bridge_drive_path("Obsidian/AI Brain", allow_root=True), "Obsidian/AI Brain")
        for bad in ("GenStudio/.env", "GenStudio/sub/.env.local", "Obsidian/AI Brain/api_token.txt", "Other/x"):
            with self.assertRaises(ValueError):
                g.bridge_drive_path(bad)
        with tempfile.TemporaryDirectory() as t:
            ctx, calls = make_ctx(t)
            r = g.bridge_dispatch({"op": "drive_ls", "path": "GenStudio", "depth": 9}, ctx)
            self.assertTrue(r["ok"]); self.assertEqual(r["entries"], ["a", "b"])
            self.assertIn("4", calls[-1]); self.assertIn(".env*", calls[-1])
            self.assertFalse(g.bridge_dispatch({"op": "drive_cat", "path": "GenStudio/.env"}, ctx)["ok"])
            r = g.bridge_dispatch({"op": "drive_get", "src": "GenStudio/Library", "dest": "bridge/down/x"}, ctx)
            self.assertIn(".env*", calls[-1])

    def test_brain_search_ranks_notes(self):
        with tempfile.TemporaryDirectory() as t:
            def run(cmd, env=None, timeout=120):
                if cmd[:2] == ["rclone", "copy"]:
                    dest = Path(cmd[3]); (dest / "wiki").mkdir(parents=True, exist_ok=True)
                    (dest / "wiki" / "Seslendirme.md").write_text("---\nx: 1\n---\nSeslendirme ve ses klonu notları. ses ses", encoding="utf-8")
                    (dest / "wiki" / "Harita.md").write_text("Harita animasyonu", encoding="utf-8")
                return cp(0, "")
            ctx, _ = make_ctx(t, run=run)
            r = g.bridge_dispatch({"op": "brain_search", "query": "ses klonu"}, ctx)
            self.assertTrue(r["ok"])
            self.assertEqual(r["results"][0]["path"], "Obsidian/AI Brain/wiki/Seslendirme.md")
            self.assertEqual(len(r["results"]), 1)
            self.assertTrue(r["results"][0]["head"].startswith("Seslendirme"))

    def test_put_copies_then_checks_and_only_copy(self):
        with tempfile.TemporaryDirectory() as root:
            (Path(root) / "bridge/in/j").mkdir(parents=True)
            (Path(root) / "bridge/in/j/f.txt").write_text("hi")
            ctx, calls = make_ctx(root)
            r = g.bridge_dispatch({"op": "drive_put", "src": "bridge/in/j", "dest": "GenStudio/Projects/p1"}, ctx)
            self.assertTrue(r["ok"] and r["verified"])
            self.assertEqual([c[1] for c in calls], ["copy", "check"])
            self.assertEqual(r["files"][0]["sha256"], hashlib.sha256(b"hi").hexdigest())
            self.assertTrue(all(c[1] not in ("sync", "move", "delete", "deletefile", "purge") for c in calls))

    def test_put_failed_check_is_not_success(self):
        with tempfile.TemporaryDirectory() as root:
            (Path(root) / "bridge/in/j").mkdir(parents=True)
            (Path(root) / "bridge/in/j/f.txt").write_text("hi")
            ctx, _ = make_ctx(root, run=lambda cmd, env=None, timeout=120: cp(1 if cmd[1] == "check" else 0))
            r = g.bridge_dispatch({"op": "drive_put", "src": "bridge/in/j", "dest": "GenStudio/Projects/p1"}, ctx)
            self.assertFalse(r["ok"])

    def test_put_empty_source_refused(self):
        with tempfile.TemporaryDirectory() as root:
            ctx, _ = make_ctx(root)
            self.assertFalse(g.bridge_dispatch({"op": "drive_put", "src": "bridge/in/none", "dest": "GenStudio/Projects/p"}, ctx)["ok"])

    def test_tts_limits_and_single_use(self):
        with tempfile.TemporaryDirectory() as root:
            ctx, calls = make_ctx(root)
            base = {"op": "tts", "call_id": CALL, "text": "merhaba", "voice": "voice_x", "style": "", "model": g.TTS_MODEL,
                    "max_tokens": 4096, "out": f"bridge/out/{CALL}/raw.wav"}
            for bad in ({"model": "gemini-other"}, {"max_tokens": 9999}, {"text": " "}, {"text": "x" * 9000}, {"call_id": "nope"}):
                r = g.bridge_dispatch({**base, **bad}, ctx)
                self.assertFalse(r["ok"], bad)
            self.assertEqual(calls, [])  # nothing reached Drive or Gemini
            first = g.bridge_dispatch(base, ctx)
            self.assertTrue(first["ok"])
            self.assertNotIn("fake-key-value", json.dumps(first))
            again = g.bridge_dispatch(base, ctx)
            self.assertFalse(again["ok"])
            self.assertIn("daha once", again["refused"])

    def test_tts_failure_still_consumes_call_id(self):
        with tempfile.TemporaryDirectory() as root:
            def boom(*a):
                raise RuntimeError("Gemini TTS HTTP 429")
            ctx, _ = make_ctx(root, tts=boom)
            req = {"op": "tts", "call_id": CALL, "text": "a", "voice": "v", "style": "", "model": g.TTS_MODEL, "max_tokens": 10, "out": f"bridge/out/{CALL}/raw.wav"}
            self.assertFalse(g.bridge_dispatch(req, ctx)["ok"])
            self.assertIn("daha once", g.bridge_dispatch(req, ctx)["refused"])


class BridgeClient(unittest.TestCase):
    def test_url_check_accepts_only_modal_host(self):
        mb._check_url("https://ta-01abc-8080-xyz.w.modal.host/AbC_-1")
        for bad in ("http://x.modal.host/a", "https://evil.com/a", "https://a.modal.host.evil.com/a", "file:///etc/passwd"):
            with self.assertRaises(mb.BridgeError):
                mb._check_url(bad)

    def test_snippets(self):
        s = mb.call_snippet({"op": "ping"})
        self.assertIn("'genstudio-cloud','bridge'", s)
        self.assertIn("GS-RESULT", s)
        self.assertIn("/bridge/in/", mb.url_snippet("up", CALL))
        with self.assertRaises(mb.BridgeError):
            mb.url_snippet("up", "../x")

    def test_pack_skips_junk_and_roundtrips(self):
        import tarfile
        with tempfile.TemporaryDirectory() as d:
            src = Path(d) / "p"
            (src / "a").mkdir(parents=True)
            (src / "a/f.txt").write_text("x")
            (src / "node_modules").mkdir()
            (src / "node_modules/j.js").write_text("y")
            with tarfile.open(mb.pack(src)) as t:
                self.assertEqual(t.getnames(), ["a/f.txt"])

    def test_confirm_requires_matching_verified_copy(self):
        with tempfile.TemporaryDirectory() as d:
            p = Path(d)
            (p / "critic").mkdir()
            (p / "exports").mkdir()
            (p / "exports/final.mp4").write_bytes(b"video")
            (p / "job.json").write_text(json.dumps({"id": CALL, "transport": {"folder": "f1"}}))
            (p / "critic/job_delivery.json").write_text(json.dumps({"video": "exports/final.mp4", "driveVerified": False}))
            res = p / "res.json"
            good = {"ok": True, "verified": True, "dest": "GenStudio/Projects/f1",
                    "files": [{"path": "exports/final.mp4", "sha256": hashlib.sha256(b"video").hexdigest()}]}
            res.write_text(json.dumps({**good, "files": [{"path": "exports/final.mp4", "sha256": "0" * 64}]}))
            with self.assertRaises(mb.BridgeError):
                mb.confirm(p, res)
            res.write_text(json.dumps({**good, "dest": "GenStudio/Projects/other"}))
            with self.assertRaises(mb.BridgeError):
                mb.confirm(p, res)
            res.write_text(json.dumps(good))
            self.assertTrue(mb.confirm(p, res)["driveVerified"])
            self.assertTrue(json.loads((p / "critic/job_delivery.json").read_text())["driveVerified"])

    def test_accept_tts_rejects_tampered_audio(self):
        with tempfile.TemporaryDirectory() as d:
            raw = Path(d) / "raw.wav"
            raw.write_bytes(b"data")
            man = Path(d) / "m.json"
            man.write_text(json.dumps({"ok": True, "files": [{"path": "raw.wav", "sha256": "0" * 64}]}))
            with self.assertRaises(mb.BridgeError):
                mb.accept_tts(raw, man, Path(d) / "out.wav")

    def test_voice_two_phase_request_created_once(self):
        import wave
        import production_run as pr
        with tempfile.TemporaryDirectory() as d:
            p = Path(d)
            from unittest.mock import patch
            from tts_natural import TTS_MAX_OUTPUT_TOKENS
            wrapper = patch.object(mb, "tts_request", wraps=mb.tts_request)
            requests = wrapper.start()
            self.addCleanup(wrapper.stop)

            first = pr.bridge_voice(p, "merhaba", "voice_x", "", "gemini-3.8-flash-tts", "k1", p / "audio/raw.wav")
            self.assertEqual(first["pending"], "modal_tts")
            again = pr.bridge_voice(p, "merhaba", "voice_x", "", "gemini-3.8-flash-tts", "k1", p / "audio/raw.wav")
            self.assertEqual(again["call_id"], first["call_id"])
            self.assertEqual(requests.call_count, 1)  # resuming does not create another request
            with self.assertRaisesRegex(pr.JobError, "Önceki Modal ses isteğinin sonucu"):
                pr.bridge_voice(p, "baska", "voice_x", "", "gemini-3.8-flash-tts", "k2", p / "audio/raw.wav")
            self.assertEqual(requests.call_count, 1)
            self.assertEqual(json.loads((p / "audio/bridge_tts_request.json").read_text())["request"]["max_tokens"], TTS_MAX_OUTPUT_TOKENS)
            # provider result: valid WAV + matching manifest
            dl = p / "audio/bridge_download"
            dl.mkdir()
            with wave.open(str(dl / "raw.wav"), "wb") as w:
                w.setnchannels(1); w.setsampwidth(2); w.setframerate(24000); w.writeframes(b"\x00\x00" * 2400)
            (p / "audio/bridge_tts_result.json").write_text(json.dumps(
                {"ok": True, "call_id": first["call_id"], "files": [{"path": "raw.wav", "sha256": mb.sha(dl / "raw.wav")}]}))
            self.assertIsNone(pr.bridge_voice(p, "merhaba", "voice_x", "", "gemini-3.8-flash-tts", "k1", p / "audio/raw.wav"))
            self.assertTrue((p / "audio/raw.wav").is_file())
            self.assertEqual(requests.call_count, 1)
            # changed text creates a fresh request only after accepting the previous one
            self.assertEqual(pr.bridge_voice(p, "baska", "voice_x", "", "gemini-3.8-flash-tts", "k2", p / "audio/raw.wav")["pending"], "modal_tts")
            self.assertEqual(requests.call_count, 2)
            self.assertFalse((p / "audio/bridge_tts_result.json").exists())
            self.assertFalse((dl / "raw.wav").exists())

    def test_tts_request_shape(self):
        r = mb.tts_request("a", "v", "", "gemini-3.8-flash-tts", 100, CALL)
        self.assertEqual(r["out"], f"bridge/out/{CALL}/raw.wav")


if __name__ == "__main__":
    unittest.main()
