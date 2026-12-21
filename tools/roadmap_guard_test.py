"""Offline deterministic tests for the execution contract; no provider calls."""
import hashlib
import json
import tempfile
import unittest
from pathlib import Path
from roadmap_guard import allowed, remember, candidates_for, record_failure, progress
from unittest.mock import patch
from production_run import JobError


class RoadmapContractTest(unittest.TestCase):
    def test_current_operator_output_required(self):
        with tempfile.TemporaryDirectory() as tmp:
            p = Path(tmp)
            approved = {"formId": "f", "values": {"topic": "test"}}
            job = {"id": "test-job", "projectForm": "f", "approvedForm": approved}
            render = {"id": "visual", "operations": ["render@givemotion"],
                      "outputs": ["scenes/a.mp4"], "dependsOn": []}
            edit = {"id": "edit", "operations": ["assemble@assembly"],
                    "outputs": ["exports/final.mp4"], "dependsOn": ["visual"]}
            plan = {"approval": approved, "steps": [render, edit]}
            plan["sha256"] = hashlib.sha256(json.dumps(plan, ensure_ascii=False, separators=(",", ":")).encode()).hexdigest()
            (p / "roadmap.lock.json").write_text(json.dumps(plan))
            (p / "scenes").mkdir()
            asset = p / "scenes/a.mp4"
            asset.write_bytes(b"test fixture")
            with self.assertRaisesRegex(JobError, "bağımlılığı"):
                allowed(p, job, "assemble", "assembly", "exports/final.mp4")
            with self.assertRaisesRegex(JobError, "yol haritasında yok"):
                allowed(p, job, "render", "hyperframes", "scenes/a.mp4")
            chosen = candidates_for(p, job, {"operation": "render", "output": "scenes/a.mp4"},
                                    [{"id": "hyperframes"}, {"id": "givemotion"}])
            self.assertEqual(chosen, [{"id": "givemotion"}])
            remember(p, job, allowed(p, job, "render", "givemotion", "scenes/a.mp4"),
                     "scenes/a.mp4", {"ok": True})
            self.assertEqual(allowed(p, job, "assemble", "assembly", "exports/final.mp4"), edit)
            asset.write_bytes(b"changed fixture")
            with self.assertRaisesRegex(JobError, "bağımlılığı"):
                allowed(p, job, "assemble", "assembly", "exports/final.mp4")

    def test_fallback_and_independent_work(self):
        with tempfile.TemporaryDirectory() as tmp:
            p = Path(tmp)
            approved = {"formId": "f", "values": {"topic": "test"}}
            job = {"id": "job", "projectForm": "f", "approvedForm": approved}
            visual = {"id": "visual", "operations": ["render@givemotion"],
                      "fallbacks": [{"operation": "render@hyperframes", "reason": "local alternative"}],
                      "outputs": ["scene.mp4"], "dependsOn": []}
            audio = {"id": "audio", "operations": ["audio@mix"],
                     "outputs": ["audio.wav"], "dependsOn": []}
            edit = {"id": "edit", "operations": ["assemble@assembly"],
                    "outputs": ["final.mp4"], "dependsOn": ["visual", "audio"]}
            plan = {"approval": approved, "steps": [visual, audio, edit]}
            plan["sha256"] = hashlib.sha256(json.dumps(plan, ensure_ascii=False, separators=(",", ":")).encode()).hexdigest()
            (p / "roadmap.lock.json").write_text(json.dumps(plan))
            inv = [{"id": "givemotion", "available": True}, {"id": "hyperframes", "available": True}]
            req = {"operation": "render", "output": "scene.mp4"}
            self.assertEqual(candidates_for(p, job, req, inv), inv[:1])
            self.assertEqual(candidates_for(p, job, req, [{**inv[0], "available": False}, inv[1]]), inv[1:])
            with patch("work_units.catalog", return_value=inv):
                with self.assertRaises(JobError):
                    allowed(p, job, "render", "hyperframes", "scene.mp4")
                record_failure(p, job, visual, "render@givemotion", req, JobError("renderer failed"))
                self.assertEqual(candidates_for(p, job, req, inv), inv)
                self.assertEqual([s["id"] for s in progress(p, job)["ready"]], ["visual", "audio"])
                self.assertEqual(allowed(p, job, "render", "hyperframes", "scene.mp4"), visual)
                (p / "scene.mp4").write_bytes(b"fallback output")
                remember(p, job, visual, "scene.mp4", {"ok": True}, "render@hyperframes")
                self.assertEqual(progress(p, job)["completed"], ["visual"])
                (p / "audio.wav").write_bytes(b"audio output")
                remember(p, job, audio, "audio.wav", {"ok": True})
                self.assertEqual([s["id"] for s in progress(p, job)["ready"]], ["edit"])
                self.assertEqual(allowed(p, job, "assemble", "assembly", "final.mp4"), edit)


if __name__ == "__main__":
    unittest.main()
