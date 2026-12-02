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
    return paths


def load_genstudio_env() -> str | None:
    """Populate os.environ with missing keys from the first discovered .env file."""
    for fp in _candidate_paths():
        if not os.path.isfile(fp):
            continue
        with open(fp, "r", encoding="utf-8-sig") as f:
            for line in f:
                s = line.strip()
                if not s or s.startswith("#") or "=" not in s:
                    continue
                k, v = s.split("=", 1)
                k = k.strip()
                v = v.strip().strip('"').strip("'")
                if k and v and not os.environ.get(k):
                    os.environ[k] = v
        return fp
    return None
