"""Read the existing vault and deliver authorized artifacts via existing storage.

No new remote, credentials, service deployment or paid account is created.
"""
import argparse
import hashlib
import json
import os
import re
import shutil
import subprocess
from pathlib import Path, PurePosixPath

MAX_NOTE = 256 * 1024


def brain_remote():
    if os.environ.get("GENSTUDIO_PREFLIGHT_LOCAL_ONLY") == "1" or not shutil.which("rclone"):
        return None
    configured = os.environ.get("GENSTUDIO_BRAIN_REMOTE", "").strip().rstrip("/")
    if not configured:
        project = os.environ.get("GENSTUDIO_PROJECTS_REMOTE", "").strip().rstrip("/")
        if re.fullmatch(r"[A-Za-z0-9_-]+:GenStudio/Projects", project):
            configured = project.split(":", 1)[0] + ":Obsidian/AI Brain"
    return configured if re.fullmatch(r"[A-Za-z0-9_-]+:[^\r\n]+", configured) else None


def safe_note(rel):
    p = PurePosixPath(rel)
    if (not isinstance(rel, str) or "\\" in rel or ":" in rel or "\n" in rel or "\r" in rel
            or not rel.startswith("wiki/") or p.suffix.lower() != ".md"
            or any(x.startswith(".") for x in p.parts)):
        raise ValueError("Invalid vault note")
    return p


def read_note(rel, root=None, remote=None):
    try:
        note = safe_note(rel)
        if root:
            base = Path(root).resolve()
            f = (base / str(note)).resolve()
            if f.is_relative_to(base) and f.is_file() and f.stat().st_size <= MAX_NOTE:
                return f.read_text(encoding="utf-8")
        if remote:
            proc = subprocess.run(["rclone", "cat", remote + "/" + str(note), "--count", str(MAX_NOTE + 1)], capture_output=True, timeout=20)
            if proc.returncode == 0 and 0 < len(proc.stdout) <= MAX_NOTE:
                return proc.stdout.decode("utf-8")
    except (OSError, ValueError, TypeError, subprocess.SubprocessError):
        pass
    return None


def digest(f):
    h = hashlib.sha256()
    with open(f, "rb") as stream:
        for part in iter(lambda: stream.read(1024 * 1024), b""):
            h.update(part)
    return h.hexdigest()


def sync_artifact(project, rel):
    from production_run import job_at, inside, remote_root, run
    from modal_bridge import project_dest
    from cost_guard import require_no_extra_cost
    p, job = job_at(project)
    if not job.get("drive"):
        return {"ok": True, "driveVerified": False, "requested": False}
    artifact = inside(p, rel)
    expected = digest(artifact)
    dest, ident = project_dest(p)
    remote = remote_root()
    if remote:
        target = remote + "/" + job["transport"]["folder"] + "/" + rel
        if job["transport"]["mode"] != "mount":
            run(["rclone", "copyto", str(artifact), target], 600)
        # Check actual remote bytes; local mount visibility is insufficient.
        observed = subprocess.run(["rclone", "hashsum", "SHA-256", target, "--download"], capture_output=True, text=True, timeout=600)
        if observed.returncode or not observed.stdout.split() or observed.stdout.split()[0].lower() != expected:
            raise RuntimeError("Drive read-back hash mismatch")
        return {"ok": True, "driveVerified": True, "dest": target, "sha256": expected}
    # Use the deployed bridge only when this existing cloud operation has
    # verified no-extra-cost evidence. Never auto-authorize cloud spending.
    require_no_extra_cost("modal", "drive-put")
    from production_run import modal_voice_client
    client = modal_voice_client()
    if client is None:
        raise RuntimeError("Existing Modal bridge unavailable to managed host")
    function, volume = client
    marker = p / "critic" / "managed-drive-attempt.json"
    marker.parent.mkdir(exist_ok=True)
    request = {"op": "drive_put", "src": "bridge/in/" + ident, "dest": dest}
    if marker.exists():
        old = json.loads(marker.read_text(encoding="utf-8"))
        result = old.get("result")
        if old.get("sha256") != expected or old.get("file") != rel or not result:
            raise RuntimeError("Existing Drive transfer unresolved; no automatic repeat")
    else:
        # Exact authorized artifact only; do not copy private context or keys.
        with volume.batch_upload(force=False) as batch:
            batch.put_file(str(artifact), "/" + request["src"] + "/" + rel)
        record = {"file": rel, "sha256": expected, "request": request}
        with marker.open("x", encoding="utf-8") as f:
            json.dump(record, f)
        result = function.remote(request)
        record["result"] = result
        marker.write_text(json.dumps(record), encoding="utf-8")
    sent = {item["path"]: item["sha256"] for item in result.get("files", [])}
    if result.get("ok") is not True or result.get("verified") is not True or result.get("dest") != dest or sent.get(rel) != expected:
        raise RuntimeError("Drive transfer could not be verified")
    return {"ok": True, "driveVerified": True, "dest": dest + "/" + rel, "sha256": expected}


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--project", required=True)
    parser.add_argument("--file", required=True)
    args = parser.parse_args()
    try:
        print(json.dumps(sync_artifact(args.project, args.file), ensure_ascii=False))
    except Exception as exc:
        print(json.dumps({"ok": False, "error": "Drive transfer not verified: " + type(exc).__name__}))
        return 1
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
