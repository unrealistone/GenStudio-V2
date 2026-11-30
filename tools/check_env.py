#!/usr/bin/env python3
"""Check available free local media and agent tools for GenStudio."""
import json
import shutil
import subprocess
import sys

BINARIES = [
    "ffmpeg",
    "ffprobe",
    "node",
    "npx",
    "python",
    "python3",
    "git",
    "blender",
    "codex",
    "claude",
    "kimi",
    "auto-editor",
    "scenedetect",
    "whisper",
    "whisperx",
]

PY_MODULES = [
    "PIL",
    "numpy",
    "faster_whisper",
    "whisperx",
    "scenedetect",
    "opentimelineio",
    "auto_editor",
]


def check_py_module(name: str) -> bool:
    try:
        __import__(name)
        return True
    except Exception:
        return False


def main() -> None:
    report = {
        "platform": sys.platform,
        "python": sys.version.split()[0],
        "binaries": {b: shutil.which(b) for b in BINARIES},
        "python_modules": {m: check_py_module(m) for m in PY_MODULES},
    }
    if "--json" in sys.argv:
        print(json.dumps(report, indent=2, ensure_ascii=False))
        return

    print(f"Platform: {report['platform']} | Python: {report['python']}")
    print("\nKurulu araçlar:")
    for k, v in report["binaries"].items():
        if v:
            print(f"  [OK] {k}: {v}")
    missing = [k for k, v in report["binaries"].items() if not v]
    if missing:
        print("  [YOK] " + ", ".join(missing))

    print("\nPython medya modülleri:")
    have_m = [k for k, v in report["python_modules"].items() if v]
    miss_m = [k for k, v in report["python_modules"].items() if not v]
    print("  [OK] " + (", ".join(have_m) if have_m else "yok"))
    print("  [YOK] " + (", ".join(miss_m) if miss_m else "yok"))


if __name__ == "__main__":
    main()
