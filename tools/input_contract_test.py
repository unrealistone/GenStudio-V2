"""Production failures must occur before artifact creation. All sources are offline fixtures."""
import os
import tempfile
import unittest
import uuid
from pathlib import Path
from unittest.mock import patch

import input_contract as contract
import managed_storage
import production_run as pr
import work_units as wu


class Enforcement(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.root = Path(temp.name)
        for ctx in (patch.dict(os.environ, GENSTUDIO_JOB_HOME=temp.name),
                    patch.object(managed_storage, "brain_remote", return_value=None)):
            ctx.start()
            self.addCleanup(ctx.stop)

    def job(self, kind="script"):
        return Path(pr.prepare(dict(kind=kind, id=str(uuid.uuid4()), brief="Sahi teknoloji haber metni",
                                    brand="sahi", genre="hybrid", aspect="9:16", creative_protocol=True))["workspace"])

    def compose(self, p, text, extra=None):
        basis = [dict(source="script/style_context.md", quote="Her haber kendi akışıyla anlatılır.", value=text)]
        if extra:
            basis.append(dict(source="script/style_context.md", quote=extra, value=text))
        choice = dict(id="start", direction="Tek cümle", basis=basis,
                      artifact=dict(format="story", path="01_story_radio.json",
                                    segments=[dict(id="opening", from_basis=list(range(len(basis))))]))
        wu.prepare(p, dict(id="story", operation="creative", phase="script", goal="Öykü",
                           candidates=[choice], selected="start"))
        return wu.execute(p, dict(id="story", operation="creative", fills={}))["text"]

    def test_brain_changes_accepted_input(self):
        for word in ["MOR", "TURUNCU"]:
            with patch.object(managed_storage, "read_note", return_value=f"İlk kelime mutlaka {word} olmalı."):
                p = self.job()
            self.assertIn(word, (p / "script/style_context.md").read_text())
            with self.assertRaisesRegex(pr.JobError, "İlk kelime"):
                self.compose(p, "Açılış B.")
            self.assertFalse((p / "01_story_radio.json").exists())
            self.assertEqual(self.compose(p, word + " kapı."), word + " kapı.")

    def test_missing_skill_and_examples(self):
        original = Path.is_file
        for suffix in ("genstudio-script/SKILL.md", "sahi/anlatim-ornekleri.md"):
            with patch.object(Path, "is_file", lambda f: original(f) and not f.as_posix().endswith(suffix)):
                p = self.job()
            with self.assertRaisesRegex(pr.JobError, "Eksik uzmanlık"):
                self.compose(p, "Açılış.")
            self.assertFalse((p / "01_story_radio.json").exists())

    def test_repo_discovery_reaches_real_artifact(self):
        repo = self.root / "sample"
        (repo / ".git").mkdir(parents=True)
        folder = repo / "skills" / "sahi-test"
        folder.mkdir(parents=True)
        rule = "İlk kelime ZUMRUT olmalı."
        (folder / "SKILL.md").write_text("---\nname: sahi-test\ndescription: Sahi teknoloji haber metni\n---\n"+rule)
        root = self.root / "studio"
        (root / "tools").mkdir(parents=True)
        (root / "tools/capabilities.cjs").write_bytes((pr.ROOT / "tools/capabilities.cjs").read_bytes())
        with patch.object(contract, "ROOT", root):
            p = self.job()
        self.assertIn(rule, (p / "script/style_context.md").read_text())
        with self.assertRaises(pr.JobError):
            self.compose(p, "ZUMRUT kapı.")
        with self.assertRaises(pr.JobError):
            self.compose(p, "Başka kapı.", rule)
        self.assertEqual(self.compose(p, "ZUMRUT kapı.", rule), "ZUMRUT kapı.")

    def test_examples_and_skill_constraints(self):
        p = self.job()
        entry = pr.read_json(p/"job.json")["phase_contexts"]["script"]
        example = entry["constraints"]["examples"][0]
        with self.assertRaisesRegex(pr.JobError, "kopyalama"):
            self.compose(p, example)
        self.assertFalse((p/"01_story_radio.json").exists())
        self.assertEqual(self.compose(p, "Bir gün kapı çalındı."), "Bir gün kapı çalındı.")

    def test_free_fallback(self):
        p = self.job("video")
        attempts = []
        def run(argv, timeout):
            attempts.append(argv[argv.index("--sources")+1])
            if len(attempts)==1:
                raise pr.JobError("unavailable")
            (p/"assets/photos/sample.jpg").write_bytes(b"fixture")
        with patch.object(pr, "run", run):
            wu.execute(p, dict(id="photos",operation="media",feature="image",output="assets/photos",query="Ankara"))
        self.assertEqual(attempts,["wikimedia","loc,nasa,cleveland"])


if __name__ == "__main__":
    unittest.main()
