"""Offline deterministic tests for the execution contract; no provider calls."""
import hashlib
import json
import tempfile
import unittest
from pathlib import Path
from roadmap_guard import allowed, remember, candidates_for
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


if __name__ == "__main__":
    unittest.main()
