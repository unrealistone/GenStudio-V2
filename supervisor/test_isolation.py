"""POSIX integration test with three actual OS users and a local HTTP job.
Requires root only to provision/switch test identities. No LLM/API calls.
The adapter's review decisions are fixtures, not assessments of creative quality.
"""
import json
import os
from pathlib import Path
import shutil
import socket
import subprocess
import sys
import tempfile
import time
import unittest


@unittest.skipUnless(os.name == "posix" and hasattr(os, "getuid") and os.getuid() == 0, "POSIX root required for separate-user integration test")
class IsolationIntegration(unittest.TestCase):
    def test_three_identities_and_automatic_release(self):
        import pwd
        try:
            accounts = [pwd.getpwnam(n) for n in ("daemon", "nobody", "www-data")]
        except KeyError:
            self.skipTest("fixture accounts daemon/nobody/www-data unavailable")
        if not shutil.which("ffmpeg") or not shutil.which("ffprobe"):
            self.skipTest("FFmpeg required")
        owner, producer, reviewer = accounts
        self.assertEqual(len({a.pw_uid for a in accounts}), 3)
        def as_user(account, args, **kwargs):
            return subprocess.run(args, user=account.pw_uid, group=account.pw_gid, extra_groups=[], **kwargs)
        with tempfile.TemporaryDirectory(prefix="gs-isolation-") as tmp:
            base = Path(tmp)
            base.chmod(0o755)
            repo = base / "repo"
            repo.mkdir()
            shutil.copytree(Path(__file__).parent, repo / "supervisor", ignore=shutil.ignore_patterns("__pycache__"))
            (repo / "RULES.md").write_text("Fixture rules", encoding="utf-8")
            (repo / "tools").mkdir()
            (repo / "tools" / "route_project.py").write_text('print("{}")\n', encoding="utf-8")
            for args in (["init", "-q"], ["add", "."], ["-c", "user.name=Fixture", "-c", "user.email=fixture@example.invalid", "commit", "-qm", "fixture"]):
                subprocess.run(["git", "-C", str(repo), *args], check=True)
            with socket.socket() as s:
                s.bind(("127.0.0.1", 0))
                port = s.getsockname()[1]
            root = base / "authority"
            subprocess.run([sys.executable, str(repo / "supervisor" / "isolation.py"), "--root", str(root), "--owner-user", owner.pw_name, "--producer-user", producer.pw_name, "--reviewer-user", reviewer.pw_name, "--port", str(port)], check=True, capture_output=True)
            private = root / "private"
            for account, paths in ((producer, [private / "config.json", private / "signing.key", root / "reviewer" / "credentials.json"]), (reviewer, [private / "signing.key", root / "producer" / "credentials.json"])):
                for target in paths:
                    p = as_user(account, [sys.executable, "-c", "import pathlib,sys; pathlib.Path(sys.argv[1]).read_bytes()", str(target)], capture_output=True)
                    self.assertNotEqual(p.returncode, 0, "cross-role read unexpectedly allowed")
                for target in (private / "forged.json", root / "library" / "RULES.md"):
                    p = as_user(account, [sys.executable, "-c", "import pathlib,sys; pathlib.Path(sys.argv[1]).write_text('forged')", str(target)], capture_output=True)
                    self.assertNotEqual(p.returncode, 0, "protected write unexpectedly allowed")
            fixture = base / "fixture.mp4"
            subprocess.run(["ffmpeg", "-v", "error", "-y", "-f", "lavfi", "-i", "color=c=black:s=1080x1920:r=5:d=3", "-c:v", "libx264", "-preset", "ultrafast", "-threads", "2", str(fixture)], check=True)
            adapter = base / "fixture_adapter.py"
            adapter.write_text('''import json,sys,shutil,zipfile
from pathlib import Path
p=Path(sys.argv[1]); a=json.loads(p.read_text(encoding="utf-8")); out=p.parent/"outputs"
if a["role"]=="reviewer":
    result={"input_sha256":a["input_sha256"],"verdict":"PASS","issues":[],"checks":{k:{"verdict":"PASS","evidence":"fixture evidence only"} for k in a["checks"]},"visual_mode":"watched","audio_mode":"not-applicable"}
    (out/"review.json").write_text(json.dumps(result))
elif a["stage"]=="plan":
    result={"genre":a["brief"]["genre"],"extra_cost":0,"tools":[{"part":"render","tool":"fixture","why":"integration test","cost_basis":"offline","alternatives":["other"]}],"claims":[]}
    (out/"plan.json").write_text(json.dumps(result))
else:
    shutil.copyfile(sys.argv[2],out/"video.mp4")
    with zipfile.ZipFile(out/"project.zip","w") as z:z.writestr("editable.txt","fixture")
''', encoding="utf-8")
            adapter_config = base / "adapter.json"
            adapter_config.write_text(json.dumps([sys.executable, str(adapter), "{request}", str(fixture)]), encoding="utf-8")
            brief = private / "brief.json"
            brief.write_text(json.dumps({"scope":"Fixture", "genre":"short-form", "brand":"_template", "aspect":"9:16", "voice":False, "audio":False, "research":False, "extra_cost":0, "max_attempts":2, "min_seconds":2, "max_seconds":4, "references":[]}), encoding="utf-8")
            os.chown(brief, owner.pw_uid, owner.pw_gid)
            controller = private / "code" / "supervisor" / "controller.py"
            destination = private / "released"
            command = [sys.executable, str(controller), "--root", str(root), "run", "--brief", str(brief), "--destination", str(destination), "--timeout", "60", "--message=-go"]
            workers = []
            processes = []
            try:
                server = subprocess.Popen(command, user=owner.pw_uid, group=owner.pw_gid, extra_groups=[], stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True)
                processes.append(server)
                for role, account in (("producer", producer), ("reviewer", reviewer)):
                    workspace = base / (role + "-work")
                    workspace.mkdir(mode=0o700)
                    os.chown(workspace, account.pw_uid, account.pw_gid)
                    cmd = [sys.executable, str(root / role / "worker.py"), "--workspace", str(workspace), "--adapter", str(adapter_config), "--timeout", "30", "--wait", "50"]
                    proc = subprocess.Popen(cmd, user=account.pw_uid, group=account.pw_gid, extra_groups=[], stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True)
                    workers.append(proc)
                    processes.append(proc)
                stdout, stderr = server.communicate(timeout=65)
                self.assertEqual(server.returncode, 0, stdout + stderr)
                self.assertTrue((destination / "release.json").exists())
                for proc in workers:
                    stdout, stderr = proc.communicate(timeout=10)
                    self.assertEqual(proc.returncode, 0, stdout + stderr)
                verify = as_user(owner, [sys.executable, str(controller), "--root", str(root), "verify", "--destination", str(destination)], capture_output=True, text=True)
                self.assertEqual(verify.returncode, 0, verify.stdout + verify.stderr)
                self.assertEqual(json.loads(verify.stdout)["metrics"]["width"], 1080)
                for account in (producer, reviewer):
                    p = as_user(account, [sys.executable, "-c", "import pathlib,sys; pathlib.Path(sys.argv[1]).write_text('forged')", str(destination / "release.json")], capture_output=True)
                    self.assertNotEqual(p.returncode, 0)
            finally:
                for proc in processes:
                    if proc.poll() is None:
                        proc.kill()
                        proc.communicate()


if __name__ == "__main__":
    unittest.main(verbosity=2)
