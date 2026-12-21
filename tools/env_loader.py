#!/usr/bin/env python3
"""Cross-device .env loader for GenStudio (never commits secrets to GitHub).

Searches in order:
  1. Already-set OS environment variables (Codespaces Secrets, CI, local shell)
  2. GENSTUDIO_ENV_FILE override if set
  3. Local workspace .env (gitignored)
  4. Google Drive GenStudio/.env across common Windows/macOS/Linux mount paths
"""
import glob
import os
import re
import shutil
import subprocess

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))


def _candidate_paths() -> list[str]:
    paths = []
    if os.environ.get("GENSTUDIO_ENV_FILE"):
        paths.append(os.environ["GENSTUDIO_ENV_FILE"])
    paths.append(os.path.join(ROOT, ".env"))
    # Common Google Drive for Desktop paths on Windows (any drive letter) and macOS/Linux
    for letter in ("G", "H", "D", "E", "F", "I"):
        for sub in ("Drive'ım", "My Drive", "Mon Drive", "Meine Ablage"):
            paths.append(f"{letter}:\\{sub}\\GenStudio\\.env")
    home = os.path.expanduser("~")
    paths.extend(glob.glob(os.path.join(home, "Library", "CloudStorage", "GoogleDrive-*", "*", "GenStudio", ".env")))
    paths.append(os.path.join(home, "Google Drive", "GenStudio", ".env"))
    projects = os.environ.get("GENSTUDIO_PROJECTS_DIR")
    if projects:
        paths.insert(1, os.path.join(os.path.dirname(projects), ".env"))
    return paths


def _load_lines(lines, restricted=False):
    for line in lines:
        s = line.strip()
        if not s or s.startswith("#") or "=" not in s:
            continue
        k, v = s.split("=", 1)
        k, v = k.strip(), v.strip().strip('"').strip("'")
        if restricted and not (k in {"GEMINI_API_KEY", "GEMINI_FREE_API_KEY", "GOOGLE_API_KEY", "GEMINI_VOICE_ID", "PEXELS_API_KEY", "PIXABAY_API_KEY"} or k.startswith(("GENSTUDIO_GEMINI_", "CLOUDFLARE_"))):
            continue
        if re.fullmatch(r"[A-Za-z_][A-Za-z0-9_]*", k) and v and not os.environ.get(k):
            os.environ[k] = v


def load_genstudio_env() -> str | None:
    """Load existing private configuration; never print or commit key values.

    An explicitly configured rclone root supports cloud workers with an existing
    authorized Drive connection. It reads precisely GenStudio/.env, not projects.
    """
    for fp in _candidate_paths():
        if not os.path.isfile(fp):
            continue
        with open(fp, "r", encoding="utf-8-sig") as f:
            _load_lines(f)
        return fp
    if os.environ.get("GENSTUDIO_PREFLIGHT_LOCAL_ONLY") == "1":
        return None
    remote = os.environ.get("GENSTUDIO_ENV_REMOTE", "").strip()
    if not remote:
        root = os.environ.get("GENSTUDIO_PROJECTS_REMOTE", "").strip().rstrip("/")
        if root.endswith(":Projects"):
            remote = root.rsplit(":", 1)[0] + ":.env"
        elif root.endswith("/Projects"):
            remote = root.rsplit("/", 1)[0] + "/.env"
    if remote and re.fullmatch(r"[A-Za-z0-9_-]+:(?:[^\r\n]+/)?\.env", remote) and shutil.which("rclone"):
        try:
            result = subprocess.run(["rclone", "cat", remote], capture_output=True, text=True, encoding="utf-8", timeout=12)
            if result.returncode == 0 and len(result.stdout) < 65536:
                _load_lines(result.stdout.splitlines(), restricted=True)
                return "configured Drive secret file"
        except (OSError, subprocess.SubprocessError, UnicodeError):
            pass
    return None
