"""GenStudio cloud workers on Modal (deployed once, spawned by tools/modal_job.py).

Safety by construction
  * Functions, not long-lived Sandboxes: a container exists only while a job runs.
  * Hard `timeout` per function, `max_containers=1`, `scaledown_window=2`,
    no warm containers. A job's own `max_seconds` is enforced inside as well.
  * CPU vs GPU is decided by tools/modal_job.py from policy.json, never here.
  * Drive access is `rclone copy` only (no sync/move/delete), under allowed prefixes.
"""
import hashlib
import json
import os
import subprocess
import time
from pathlib import Path

import modal

APP_NAME = "genstudio-cloud"
_DEFAULT_TIMEOUTS = {"cpu": 1800, "gpu_t4": 300}
try:  # present at deploy time; inside the container only this module is shipped
    _policy = json.loads((Path(__file__).parent / "policy.json").read_text(encoding="utf-8"))
    TIMEOUTS = {k: v["function_timeout_s"] for k, v in _policy["resources"].items()}
    DRIVE_PREFIXES = tuple(_policy["drive"]["allowed_root_prefixes"])
    DRIVE_SECRET = _policy["drive"]["secret_name"]
except Exception:
    TIMEOUTS = dict(_DEFAULT_TIMEOUTS)
    DRIVE_PREFIXES = ("Projects/", "GenStudio/Projects/")
    DRIVE_SECRET = "genstudio-drive"

app = modal.App(APP_NAME)
image = (modal.Image.debian_slim(python_version="3.12")
         .apt_install("ffmpeg", "rclone", "fonts-dejavu-core"))
jobs_vol = modal.Volume.from_name("genstudio-jobs", create_if_missing=True)
code_vol = modal.Volume.from_name("genstudio-code", create_if_missing=True)
# Attach the Drive secret only when the user created it and deploys with
# GENSTUDIO_DEPLOY_DRIVE=1 (a missing secret would break every function).
secrets = [modal.Secret.from_name(DRIVE_SECRET)] if os.environ.get("GENSTUDIO_DEPLOY_DRIVE") == "1" else []
COMMON = dict(image=image, volumes={"/jobs": jobs_vol, "/code": code_vol}, secrets=secrets,
              max_containers=1, min_containers=0, scaledown_window=2, retries=0,
              restrict_modal_access=True)


# ---------- helpers (pure; unit-tested offline) ----------

def safe_rel(path, what="yol"):
    if not isinstance(path, str) or not path.strip():
        raise ValueError(f"{what}: bos yol")
    if path.startswith(("/", "\\", "~")) or "\\" in path or ":" in path or any(p in ("..", "") for p in path.split("/")):
        raise ValueError(f"{what}: guvensiz yol: {path!r}")
    return path


def rclone_cmd(direction, remote_path, local_path, prefixes=DRIVE_PREFIXES):
    """Only `copy` is ever built: never sync, move or delete."""
    safe_rel(remote_path, "drive")
    if not remote_path.startswith(tuple(prefixes)):
        raise ValueError(f"drive yolu izinli kok disinda: {remote_path!r}")
    safe_rel(local_path, "yerel")
    remote = f"gdrive:{remote_path}"
    src, dst = (remote, local_path) if direction == "pull" else (local_path, remote)
    return ["rclone", "copy", src, dst, "--checksum", "--no-traverse"]


def rclone_check_cmd(local_path, remote_path):
    return ["rclone", "check", local_path, f"gdrive:{remote_path}", "--one-way"]


def sha256(path):
    h = hashlib.sha256()
    with open(path, "rb") as f:
        for chunk in iter(lambda: f.read(1 << 20), b""):
            h.update(chunk)
    return h.hexdigest()


def list_outputs(work):
    out_dir = Path(work) / "out"
    if not out_dir.is_dir():
        return []
    return [{"path": str(p.relative_to(work)), "bytes": p.stat().st_size, "sha256": sha256(p)}
            for p in sorted(out_dir.rglob("*")) if p.is_file()]


def tail(text, n=4000):
    return (text or "")[-n:]


class JobTimeout(Exception):
    pass


def sh(cmd, cwd, deadline, env=None):
    left = deadline - time.time()
    if left <= 1:
        raise JobTimeout("sure doldu")
    try:
        p = subprocess.run(cmd, cwd=cwd, capture_output=True, text=True, timeout=left, env=env)
    except subprocess.TimeoutExpired as e:
        raise JobTimeout(f"zaman asimi: {cmd[0]}") from e
    return p


def drive_env():
    env = dict(os.environ)
    env.setdefault("RCLONE_CONFIG_GDRIVE_TYPE", "drive")
    return env


# ---------- job runner ----------

def run_job(spec, work_root="/jobs", code_root="/code"):
    t0 = time.time()
    jid = spec["job_id"]
    max_s = int(spec["max_seconds"])
    deadline = t0 + max_s
    work = Path(work_root) / jid
    (work / "out").mkdir(parents=True, exist_ok=True)
    res = {"job_id": jid, "kind": spec["kind"], "status": "ok", "outputs": [], "stdout_tail": "", "stderr_tail": ""}
    out, err = [], []
    try:
        drive = spec.get("drive") or {}
        denv = drive_env() if drive else None
        for item in drive.get("pull", []):
            p = sh(rclone_cmd("pull", item["from"], item["to"]), work, deadline, denv)
            out.append(p.stdout); err.append(p.stderr)
            if p.returncode:
                raise RuntimeError("drive pull basarisiz")
        kind, args = spec["kind"], spec.get("args", [])
        if kind == "probe":
            cmds = [["ffmpeg", "-version"], ["nproc"], ["python3", "--version"], ["rclone", "version"]]
        elif kind == "gpu_probe":
            cmds = [["nvidia-smi", "--query-gpu=name,memory.total,driver_version", "--format=csv,noheader"]]
        elif kind == "ffmpeg":
            cmds = [["ffmpeg", "-y", "-hide_banner", *args]]
        elif kind in ("script_cpu", "script_gpu"):
            script = Path(code_root) / safe_rel(args[0], "script")
            if not script.is_file():
                raise RuntimeError(f"script yok: /code/{args[0]} (sync-code calistirildi mi?)")
            cmds = [["python3", str(script), *args[1:]]]
        else:
            raise RuntimeError(f"uygulanmamis is turu: {kind}")
        for c in cmds:
            p = sh(c, work, deadline)
            out.append(p.stdout); err.append(p.stderr)
            if p.returncode:
                raise RuntimeError(f"komut basarisiz ({c[0]} -> {p.returncode})")
        for item in drive.get("push", []):
            src = safe_rel(item["from"], "push yerel")
            for c in (rclone_cmd("push", item["to"], src), rclone_check_cmd(src, item["to"])):
                p = sh(c, work, deadline, denv)
                out.append(p.stdout); err.append(p.stderr)
                if p.returncode:
                    raise RuntimeError("drive push/dogrulama basarisiz; cikti Drive'a yazildi sayilmaz")
        res["outputs"] = list_outputs(work)
    except JobTimeout as e:
        res.update(status="timeout", error=str(e))
    except Exception as e:
        res.update(status="error", error=f"{e.__class__.__name__}: {e}"[:500])
    res["elapsed_s"] = round(time.time() - t0, 2)
    res["stdout_tail"], res["stderr_tail"] = tail("".join(out)), tail("".join(err))
    (work / "result.json").write_text(json.dumps(res, indent=2), encoding="utf-8")
    return res


def _finish(res):
    try:
        jobs_vol.commit()
    except Exception:
        pass
    return res


@app.function(cpu=2, memory=4096, timeout=TIMEOUTS["cpu"], **COMMON)
def run_cpu(spec: dict) -> dict:
    code_vol.reload()
    return _finish(run_job(spec))


@app.function(gpu="T4", cpu=2, memory=8192, timeout=TIMEOUTS["gpu_t4"], **COMMON)
def run_gpu(spec: dict) -> dict:
    code_vol.reload()
    return _finish(run_job(spec))


# ---------- central gateway (server-side controller) ----------
# Devices call this function with their own Modal auth (MCP or token). The
# controller, policy and ledger all live here, so there is no per-device
# install and no extra key. attest-cost and resume are NOT exposed: they stay
# user-only in the user's own terminal.
API_COMMANDS = ("plan", "submit", "status", "reconcile", "budget", "kill-all")


def _api_image():
    img = modal.Image.debian_slim(python_version="3.12")
    if modal.is_local():
        root = Path(__file__).resolve().parent.parent
        img = (img.add_local_file(str(root / "tools" / "modal_job.py"), "/app/tools/modal_job.py")
                  .add_local_file(str(root / "modal_app" / "policy.json"), "/app/modal_app/policy.json"))
    return img


def api_dispatch(req, mj, tmpdir=None):
    """Pure dispatcher (unit-tested offline with a fake controller module)."""
    import tempfile
    from types import SimpleNamespace
    if not isinstance(req, dict) or req.get("cmd") not in API_COMMANDS:
        return {"ok": False, "refused": f"komut izinli degil; izinliler: {', '.join(API_COMMANDS)}"}
    cmd = req["cmd"]
    ctx = {"policy": mj.load_policy(), "ledger": mj.VolumeLedger}
    try:
        if cmd in ("plan", "submit"):
            if not isinstance(req.get("spec"), dict):
                return {"ok": False, "refused": "spec (nesne) gerekli"}
            with tempfile.NamedTemporaryFile("w", suffix=".json", delete=False, dir=tmpdir, encoding="utf-8") as f:
                json.dump(req["spec"], f)
            args = SimpleNamespace(spec=f.name)
        elif cmd == "status":
            if not isinstance(req.get("job_id"), str):
                return {"ok": False, "refused": "job_id gerekli"}
            args = SimpleNamespace(job_id=req["job_id"])
        else:
            args = SimpleNamespace()
        return mj.COMMANDS[cmd](args, ctx)
    except mj.GuardError as e:
        return {"ok": False, "refused": str(e)}


@app.function(image=_api_image(), cpu=0.25, memory=256, timeout=120, max_containers=2,
              min_containers=0, scaledown_window=2, retries=0)
def api(req: dict) -> dict:
    import sys
    sys.path.insert(0, "/app/tools")
    import modal_job
    return api_dispatch(req, modal_job)
