#!/usr/bin/env python3
"""Local, capability-based setup for the native workshop. No model call."""
import argparse
import importlib.util
import json
import shutil
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "tools"))

def call(args):
    subprocess.run(args, cwd=ROOT, check=True, stdin=subprocess.DEVNULL,
                   stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, timeout=1200)

def setup(approval):
    """Install only relevant existing dependencies; use the repository lock."""
    kind, values = approval["kind"], approval["values"]
    if kind in ("video", "audio") and not all(shutil.which(x) for x in ("ffmpeg", "ffprobe")):
        return {"ok": False, "error": "FFmpeg/ffprobe PATH üzerinde yok; sistem paketi kurulumu ayrıca doğrulanmalı."}
    visuals = values.get("visuals") or []
    motion = kind == "video" and (not visuals or any(x in visuals for x in ("Motion design", "Veri görselleştirme", "Taktik animasyonları")))
    changes = []
    if motion:
        import givemotion_render as gm
        if not gm.ready():
            npm = shutil.which("npm.cmd") or shutil.which("npm")
            if not npm or not shutil.which("node"):
                return {"ok": False, "error": "Node.js/npm erişilemiyor; GiveMotion kurulumu doğrulanamadı."}
            if not gm.package():
                call([npm, "ci", "--no-audit", "--no-fund", "--ignore-scripts"])
                changes.append("npm ci")
            if not gm.package():
                return {"ok": False, "error": "Kilitli GiveMotion paketi kurulmadı."}
            if not gm.ready():
                call(["node", str(gm.package() / "src" / "cli.js"), "install"])
                changes.append("GiveMotion browser")
            if not gm.ready():
                return {"ok": False, "error": "GiveMotion gerçek tarayıcı kontrolü geçmedi."}
    # Existing Python environment is not modified blindly. The candidate
    # reports missing native modules and keeps the same project open.
    modules = ["PIL", "numpy"] if kind == "video" else []
    if kind in ("video", "audio") and values.get("voice") not in (None, "none"):
        modules.append("faster_whisper")
    missing = [x for x in modules if not importlib.util.find_spec(x)]
    if missing:
        packages = {"PIL":"pillow>=10.0.0","numpy":"numpy>=1.26.0","faster_whisper":"faster-whisper>=1.0.3"}
        call([sys.executable, "-m", "pip", "install", "--disable-pip-version-check", *[packages[m] for m in missing]])
        importlib.invalidate_caches()
        if any(not importlib.util.find_spec(m) for m in missing):
            return {"ok":False,"error":"Yerel Python kurulumu doğrulanamadı."}
        changes.extend(missing)
    from studio_brand_assets import inventory
    return {"ok": True, "installed": changes, "givemotion": motion, "brandAssets": inventory() if values.get("brand")=="sahi" else {}}

if __name__ == "__main__":
    p = argparse.ArgumentParser()
    p.add_argument("--json", action="store_true")
    p.parse_args()
    try:
        result = setup(json.load(sys.stdin))
    except (OSError, ValueError, subprocess.SubprocessError) as exc:
        result = {"ok": False, "error": "Yerel kurulum başarısız: " + type(exc).__name__}
    print(json.dumps(result, ensure_ascii=False))
    sys.exit(0 if result.get("ok") else 1)
