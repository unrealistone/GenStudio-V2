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
    BRAIN_ROOT = _policy["drive"].get("brain_root", "Obsidian/AI Brain")
except Exception:
    # Inside the container only this module is shipped: keep these equal to policy.json.
    TIMEOUTS = dict(_DEFAULT_TIMEOUTS)
    DRIVE_PREFIXES = ("GenStudio/", "Obsidian/AI Brain/", "Projects/")
    DRIVE_SECRET = "genstudio-drive"
    BRAIN_ROOT = "Obsidian/AI Brain"

app = modal.App(APP_NAME)
image = (modal.Image.debian_slim(python_version="3.12")
         .apt_install("ffmpeg", "rclone", "fonts-dejavu-core"))
cpu_image = (modal.Image.from_registry("node:22-bookworm-slim", add_python="3.12")
             .apt_install("ffmpeg", "rclone", "fonts-dejavu-core", "chromium")
             .run_commands("npm install --prefix /opt/genstudio --no-audit --no-fund --ignore-scripts givemotion@0.1.9")
             .env({"GIVEMOTION_CHROME": "/usr/bin/chromium", "GIVEMOTION_MAX_BROWSERS": "2"}))
jobs_vol = modal.Volume.from_name("genstudio-jobs", create_if_missing=True)
code_vol = modal.Volume.from_name("genstudio-code", create_if_missing=True)
# The user-created `genstudio-drive` secret is attached to every job function.
# Must NOT depend on an environment variable: the container re-imports this
# module without it, and a different dependency list makes every function fail
# at startup ("Function has N dependencies but container got M object ids").
secrets = [modal.Secret.from_name(DRIVE_SECRET)]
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


@app.function(cpu=2, memory=4096, timeout=TIMEOUTS["cpu"], **{**COMMON, "image": cpu_image})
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
# install and no extra key. resume is NOT exposed: it stays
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


# ---------- Drive + Gemini bridge (cloud chats without rclone/token) ----------
# Cloud chats cannot hold the Drive token or the Gemini key. They reach both
# only through this function: Drive access comes from the existing
# `genstudio-drive` secret, the Gemini key is read inside the container from
# GenStudio/.env and never returned. Files move through the `genstudio-jobs`
# volume under bridge/ (shell <-> volume with modal-volume-url, no token).
# Only `rclone copy` + `rclone check`: no delete, move or sync. The server enforces request limits
# and a one-use call_id to prevent duplicate synthesis.
BRIDGE_OPS = ("ping", "drive_put", "drive_get", "drive_ls", "drive_cat", "brain_search", "tts")
# Secrets never leave Drive through the bridge (the Gemini key lives in GenStudio/.env).
SECRET_NAME = __import__("re").compile(r"(?:^|/)(?:\.env[^/]*|[^/]*(?:secret|credential|token|password)[^/]*)$", __import__("re").I)
RCLONE_SECRET_EXCLUDES = ["--exclude", ".env*", "--exclude", "*secret*", "--exclude", "*credential*", "--exclude", "*token*", "--exclude", "*password*"]
CAT_MAX_BYTES = 300_000
TTS_MODEL = "gemini-3.8-flash-tts"
TTS_MAX_BYTES = 8192
TTS_MAX_TOKENS = 4096
BRIDGE_MAX_FILES = 200
BRIDGE_MAX_BYTES = 2 << 30
ENV_REMOTE = "gdrive:GenStudio/.env"


def bridge_vol_path(rel, root="/jobs"):
    safe_rel(rel, "volume")
    if not rel.startswith("bridge/") or rel.rstrip("/") == "bridge":
        raise ValueError(f"volume yolu bridge/ altinda olmali: {rel!r}")
    return Path(root) / rel


def bridge_drive_path(rel, prefixes=DRIVE_PREFIXES, allow_root=False):
    safe_rel(rel, "drive")
    if SECRET_NAME.search(rel.rstrip("/")):
        raise ValueError(f"gizli dosya kopruden okunmaz/yazilmaz: {rel!r}")
    for pre in prefixes:
        if (rel.startswith(pre) and rel[len(pre):].strip("/")) or (allow_root and rel.rstrip("/") == pre.rstrip("/")):
            return rel.rstrip("/")
    raise ValueError(f"drive yolu izinli koklerin altinda olmali ({', '.join(prefixes)}): {rel!r}")


def _walk_files(base):
    base = Path(base)
    return [p for p in sorted(base.rglob("*")) if p.is_file()] if base.is_dir() else ([base] if base.is_file() else [])


def _describe(base, files):
    base = Path(base)
    return [{"path": p.name if base.is_file() else str(p.relative_to(base)), "bytes": p.stat().st_size, "sha256": sha256(p)} for p in files]


def parse_env_key(text):
    """GEMINI_API_KEY from an .env text; the value never leaves the caller."""
    for line in (text or "").splitlines():
        k, _, v = line.strip().partition("=")
        if k.strip() in ("GEMINI_API_KEY", "GOOGLE_API_KEY") and v.strip():
            return v.strip().strip("\"'")
    return None


def _commit_jobs():
    try:
        jobs_vol.commit()
    except Exception:
        pass


def _default_ctx():
    def run(cmd, env=None, timeout=120):
        return subprocess.run(cmd, capture_output=True, text=True, timeout=timeout, env=env)

    def http_status(key):
        import urllib.request
        import urllib.error
        req = urllib.request.Request("https://generativelanguage.googleapis.com/v1beta/models?pageSize=1", headers={"x-goog-api-key": key})
        try:
            with urllib.request.urlopen(req, timeout=15) as r:
                return r.status
        except urllib.error.HTTPError as e:
            return e.code

    def tts(key, text, voice, style, model, max_tokens, out):
        import sys
        sys.path.insert(0, "/app/tools")
        import tts_natural
        tts_natural.request_gemini_wav(key, text, voice, style, model, max_tokens, out)

    return {"root": "/jobs", "run": run, "http_status": http_status, "tts": tts, "env": drive_env(), "commit": _commit_jobs}


def bridge_dispatch(req, ctx=None):
    """Pure dispatcher; every external effect goes through ctx (offline tests)."""
    if not isinstance(req, dict) or req.get("op") not in BRIDGE_OPS:
        return {"ok": False, "refused": f"islem izinli degil; izinliler: {', '.join(BRIDGE_OPS)}"}
    ctx = ctx or _default_ctx()
    op, root, run, env = req["op"], ctx["root"], ctx["run"], ctx.get("env")
    try:
        if op == "ping":
            ls = run(["rclone", "lsf", "gdrive:GenStudio", "--max-depth", "1"], env)
            cat = run(["rclone", "cat", ENV_REMOTE], env)
            key = parse_env_key(cat.stdout) if cat.returncode == 0 else None
            return {"ok": ls.returncode == 0 and bool(key), "drive_ok": ls.returncode == 0,
                    "drive_entries": len([x for x in ls.stdout.splitlines() if x.strip()]),
                    "gemini_key_present": bool(key), "gemini_http": ctx["http_status"](key) if key else None,
                    "paid_generation_calls": 0}
        if op == "drive_put":
            dest, src = bridge_drive_path(req.get("dest", "")), bridge_vol_path(req.get("src", ""), root)
            files = _walk_files(src)
            if not files or len(files) > BRIDGE_MAX_FILES or sum(p.stat().st_size for p in files) > BRIDGE_MAX_BYTES:
                return {"ok": False, "refused": "kaynak bos ya da sinirlari asiyor"}
            desc = _describe(src, files)
            for cmd in (["rclone", "copy", str(src), f"gdrive:{dest}", "--checksum"],
                        ["rclone", "check", str(src), f"gdrive:{dest}", "--one-way"]):
                p = run(cmd, env, 600)
                if p.returncode:
                    return {"ok": False, "stage": cmd[1], "error": "drive aktarimi/dogrulamasi basarisiz; Drive'a yazildi sayilmaz", "files": desc}
            return {"ok": True, "verified": True, "dest": dest, "files": desc}
        if op == "drive_get":
            src, dest = bridge_drive_path(req.get("src", "")), bridge_vol_path(req.get("dest", ""), root)
            dest.mkdir(parents=True, exist_ok=True)
            p = run(["rclone", "copy", f"gdrive:{src}", str(dest), "--checksum", *RCLONE_SECRET_EXCLUDES], env, 600)
            files = _walk_files(dest)
            if p.returncode or not files:
                return {"ok": False, "error": "drive okuma basarisiz ya da bos"}
            ctx["commit"]()
            return {"ok": True, "src": src, "volume": req["dest"], "files": _describe(dest, files)}
        if op == "drive_ls":
            path = bridge_drive_path(req.get("path", ""), allow_root=True)
            depth = max(1, min(int(req.get("depth", 1)), 4))
            p = run(["rclone", "lsf", f"gdrive:{path}", "--max-depth", str(depth), *RCLONE_SECRET_EXCLUDES], env, 300)
            if p.returncode:
                return {"ok": False, "error": "drive listeleme basarisiz"}
            entries = [x for x in p.stdout.splitlines() if x.strip()]
            return {"ok": True, "path": path, "entries": entries[:1000], "truncated": len(entries) > 1000}
        if op == "drive_cat":
            path = bridge_drive_path(req.get("path", ""))
            p = run(["rclone", "cat", f"gdrive:{path}", "--count", str(CAT_MAX_BYTES)], env, 300)
            if p.returncode:
                return {"ok": False, "error": "drive dosyasi okunamadi"}
            return {"ok": True, "path": path, "text": p.stdout, "truncated": len(p.stdout.encode("utf-8")) >= CAT_MAX_BYTES}
        if op == "brain_search":
            import re as _re
            import tempfile
            words = [w for w in _re.findall(r"[\w]{3,}", str(req.get("query", "")).lower())][:20]
            if not words:
                return {"ok": False, "refused": "arama kelimesi yok"}
            limit = max(1, min(int(req.get("limit", 8)), 20))
            base = bridge_drive_path(req.get("root", BRAIN_ROOT), allow_root=True)
            with tempfile.TemporaryDirectory() as tmp:
                p = run(["rclone", "copy", f"gdrive:{base}", tmp, "--include", "*.md", *RCLONE_SECRET_EXCLUDES], env, 280)
                if p.returncode:
                    return {"ok": False, "error": "AI Brain okunamadi"}
                hits = []
                for f in Path(tmp).rglob("*.md"):
                    try:
                        text = f.read_text(encoding="utf-8", errors="ignore")
                    except OSError:
                        continue
                    hay = (f.name + " " + text).lower()
                    score = sum(hay.count(w) for w in words) + 5 * sum(w in f.name.lower() for w in words)
                    if score:
                        body = _re.sub(r"^---[\s\S]*?---", "", text).strip()
                        hits.append({"path": f"{base}/{f.relative_to(tmp).as_posix()}", "score": score, "head": " ".join(body.split())[:400]})
            hits.sort(key=lambda h: -h["score"])
            return {"ok": True, "root": base, "query": words, "results": hits[:limit]}
        # tts: validate request format and provider limits.
        import uuid
        call_id = str(uuid.UUID(str(req.get("call_id", ""))))
        text, style, voice, model = req.get("text", ""), req.get("style", ""), req.get("voice", ""), req.get("model", "")
        tokens = req.get("max_tokens")
        if model != TTS_MODEL or not voice or not text.strip() or len((text + style).encode("utf-8")) > TTS_MAX_BYTES \
                or not isinstance(tokens, int) or not 1 <= tokens <= TTS_MAX_TOKENS:
            return {"ok": False, "refused": "ses istegi sinirlara uymuyor; API cagrisi yapilmadi"}
        out = bridge_vol_path(req.get("out", ""), root)
        marker = Path(root) / "bridge" / "calls" / call_id
        marker.parent.mkdir(parents=True, exist_ok=True)
        try:
            os.close(os.open(marker, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600))
        except FileExistsError:
            return {"ok": False, "refused": "bu call_id daha once kullanildi; tekrar cagri yapilmadi"}
        ctx["commit"]()  # consumed even if the provider fails, like the local grant
        cat = run(["rclone", "cat", ENV_REMOTE], env)
        key = parse_env_key(cat.stdout) if cat.returncode == 0 else None
        if not key:
            return {"ok": False, "error": "Gemini anahtari Drive .env icinde okunamadi; API cagrisi yapilmadi"}
        out.parent.mkdir(parents=True, exist_ok=True)
        ctx["tts"](key, text, voice, style, model, tokens, str(out))
        ctx["commit"]()
        return {"ok": True, "call_id": call_id, "volume": req["out"], "files": _describe(out.parent, [out])}
    except (ValueError, RuntimeError, OSError, subprocess.SubprocessError) as e:
        return {"ok": False, "error": f"{e.__class__.__name__}: {str(e)[:300]}"}


def _bridge_image():
    img = modal.Image.debian_slim(python_version="3.12").apt_install("rclone")
    if modal.is_local():
        root = Path(__file__).resolve().parent.parent
        for n in ("tts_natural.py", "env_loader.py"):
            img = img.add_local_file(str(root / "tools" / n), f"/app/tools/{n}")
    return img


@app.function(image=_bridge_image(), cpu=1, memory=1024, timeout=300, volumes={"/jobs": jobs_vol}, secrets=secrets,
              max_containers=1, min_containers=0, scaledown_window=2, retries=0)
def bridge(req: dict) -> dict:
    jobs_vol.reload()
    return bridge_dispatch(req)
