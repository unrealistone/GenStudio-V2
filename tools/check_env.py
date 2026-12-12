#!/usr/bin/env python3
"""Check available free cross-device media, engine, and agent tools for GenStudio."""
import json
import os
import shutil
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))

BINARIES = [
    "ffmpeg",
    "ffprobe",
    "node",
    "npx",
    "npm",
    "python",
    "python3",
    "git",
    "auto-editor",
    "scenedetect",
    "yt-dlp",
    "manim",
    "blender",
    "codex",
    "claude",
    "kimi",
]

PY_MODULES = [
    "PIL",
    "numpy",
    "scenedetect",
    "faster_whisper",
    "opentimelineio",
    "pedalboard",
    "yt_dlp",
    "manim",
    "pycaps",
    "stable_whisper",
    "build123d",
    "trimesh",
    "manifold3d",
]

JS_PACKAGES = ["gsap", "roughjs", "d3", "playwright", "playwright-core"]


def check_py_module(name: str) -> bool:
    try:
        __import__(name)
        return True
    except Exception:
        return False


def check_whisper_file_read() -> bool | None:
    """Import is not enough: some av versions fail when faster-whisper reads a file. None = not installed."""
    if not check_py_module("faster_whisper"):
        return None
    import tempfile
    import wave
    try:
        from faster_whisper.audio import decode_audio
        with tempfile.TemporaryDirectory() as d:
            path = os.path.join(d, "probe.wav")
            with wave.open(path, "wb") as w:
                w.setnchannels(1)
                w.setsampwidth(2)
                w.setframerate(16000)
                w.writeframes(bytes(3200))
            decode_audio(path)
        return True
    except Exception:
        return False


def check_js_pkg(name: str) -> bool:
    return os.path.isdir(os.path.join(ROOT, "node_modules", name))


def count_playbooks() -> int:
    manifest = os.path.join(ROOT, "playbooks", "manifest.json")
    if not os.path.isfile(manifest):
        return 0
    try:
        with open(manifest, "r", encoding="utf-8") as f:
            data = json.load(f)
        return sum(len(item.get("files", [])) for item in data)
    except Exception:
        return 0


def main() -> None:
    report = {
        "platform": sys.platform,
        "python": sys.version.split()[0],
        "repo_root": ROOT,
        "binaries": {b: shutil.which(b) for b in BINARIES},
        "python_modules": {m: check_py_module(m) for m in PY_MODULES},
        "js_packages": {p: check_js_pkg(p) for p in JS_PACKAGES},
        "faster_whisper_file_read": check_whisper_file_read(),
        "playbooks_installed": count_playbooks(),
    }
    if "--json" in sys.argv:
        print(json.dumps(report, indent=2, ensure_ascii=False))
        return

    print(f"Platform: {report['platform']} | Python: {report['python']}")
    print(f"Installed craft playbooks: {report['playbooks_installed']}")
    print("\nKurulu komut satiri araclari:")
    for k, v in report["binaries"].items():
        if v:
            print(f"  [OK] {k}: {v}")
    missing_bin = [k for k, v in report["binaries"].items() if not v]
    if missing_bin:
        print("  [YOK / OPSIYONEL] " + ", ".join(missing_bin))

    print("\nPython modulleri:")
    have_m = [k for k, v in report["python_modules"].items() if v]
    miss_m = [k for k, v in report["python_modules"].items() if not v]
    print("  [OK] " + (", ".join(have_m) if have_m else "yok"))
    print("  [YOK / OPSIYONEL] " + (", ".join(miss_m) if miss_m else "yok"))

    if report["faster_whisper_file_read"] is False:
        print("  [UYARI] faster_whisper yuklenebiliyor ama dosyadan ses okuyamiyor (av surumu?). "
              "Sesi ffmpeg ile cozup numpy dizisi vererek deneyin.")

    print("\nMotion-kit JS kutuphaneleri:")
    have_j = [k for k, v in report["js_packages"].items() if v]
    miss_j = [k for k, v in report["js_packages"].items() if not v]
    print("  [OK] " + (", ".join(have_j) if have_j else "yok"))
    if miss_j:
        print("  [YOK] " + ", ".join(miss_j) + " (npm install calistirin)")


if __name__ == "__main__":
    main()
