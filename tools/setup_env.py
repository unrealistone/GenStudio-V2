#!/usr/bin/env python3
"""Cross-device bootstrap installer for GenStudio (Windows, macOS, Linux, Codespaces)."""
import argparse
import os
import shutil
import subprocess
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))

OPTIONAL_ENGINES = {
    "rembg": {"pip": ["rembg"], "note": "MIT - Lightweight CPU ONNX background removal (use u2net model) for layered cutouts"},
    "manim": {"pip": ["manim"], "note": "MIT - Mathematical/geometric/algorithmic 2D/3D explainer engine (CPU Cairo)"},
    "pycaps": {"pip": ["pycaps"], "note": "MIT - CSS-styled animated kinetic subtitles for Shorts/Reels"},
    "stable-ts": {"pip": ["stable-ts"], "note": "MIT - Stabilized forced word alignment for difficult audio"},
    "cad": {"pip": ["build123d", "pillow", "numpy", "scipy", "opencv-python-headless"], "note": "Apache-2.0 - Parametric solid B-Rep CAD engine (OpenCASCADE STEP export + visual verification)"},
}


def run(cmd: list[str], cwd: str = ROOT) -> int:
    print(f">>> {' '.join(cmd)}")
    return subprocess.run(cmd, cwd=cwd, check=False).returncode


def main() -> None:
    p = argparse.ArgumentParser(description="Bootstrap GenStudio dependencies on any PC or cloud workspace.")
    p.add_argument("--with-optional", nargs="*", choices=list(OPTIONAL_ENGINES.keys()), default=[],
                   help="Install optional on-demand Python engines.")
    p.add_argument("--skip-npm", action="store_true", help="Skip npm install.")
    p.add_argument("--skip-pip", action="store_true", help="Skip pip install.")
    p.add_argument("--browser-render", action="store_true",
                   help="Install the optional Playwright renderer dependency when the approved task needs it.")
    p.add_argument("--with-showreel", action="store_true", help="Install the local showreel renderer and browser.")
    p.add_argument("--with-givemotion", action="store_true", help="Check GiveMotion and install Chrome if missing.")
    p.add_argument("--with-motion-engines", action="store_true", help="Install FT-Motion and optional ReelForge GPU dependencies.")
    args = p.parse_args()

    if not args.skip_pip:
        req = os.path.join(ROOT, "requirements.txt")
        if run([sys.executable, "-m", "pip", "install", "-r", req]) != 0:
            sys.exit(1)

    for opt in args.with_optional:
        pkgs = OPTIONAL_ENGINES[opt]["pip"]
        print(f"Installing optional engine '{opt}': {OPTIONAL_ENGINES[opt]['note']}")
        if run([sys.executable, "-m", "pip", "install", *pkgs]) != 0:
            print(f"[WARN] Optional engine '{opt}' failed to install cleanly.")

    npm_bin = shutil.which("npm.cmd") or shutil.which("npm")
    if not args.skip_npm:
        if not npm_bin:
            print("[WARN] npm not found on PATH. Install Node.js 22+ to use HyperFrames & Motion-Kit.")
        else:
            if run([npm_bin, "ci", "--no-audit", "--no-fund"]) != 0:
                sys.exit(1)

    if args.with_givemotion:
        from givemotion_render import package, ready
        if not package() or not all(shutil.which(x) for x in ("node","ffmpeg","ffprobe")):
            sys.exit("GiveMotion requires npm ci, Node.js 22 and FFmpeg with ffprobe")
        if not ready():
            if run(["node", str(package()/"src/cli.js"), "install"]) or not ready():
                sys.exit("Check GIVEMOTION_CHROME and Node.js version")
    if args.browser_render:
        npm_bin = shutil.which("npm.cmd") or shutil.which("npm")
        if not npm_bin or run([npm_bin, "install", "--no-save", "--package-lock=false", "--no-audit", "--no-fund", "playwright"]) != 0:
            sys.exit("Playwright install failed")
    if args.with_showreel:
        if not npm_bin:
            p.error("--with-showreel requires npm and Node.js 22+")
        prefix = os.path.join(ROOT, ".genstudio", "showreel-tools")
        if run([npm_bin, "install", "--prefix", prefix, "--save-exact", "--no-audit",
                "--no-fund", "hyperframes@0.10.58"]) != 0:
            sys.exit(1)
        cli = os.path.join(prefix, "node_modules", "hyperframes", "bin", "hyperframes.mjs")
        node = shutil.which("node")
        if not node or run([node, cli, "browser", "ensure"]) != 0:
            sys.exit(1)
    if args.with_motion_engines:
        if not npm_bin or run([npm_bin, "ci", "--no-audit", "--no-fund", "--ignore-scripts"],
                              cwd=os.path.join(ROOT, "engine", "ft-motion")):
            sys.exit("FT-Motion dependency installation failed")
        gpu_target = os.path.join(ROOT, "tools", ".runtime", "reelforge-gpu")
        if run([sys.executable, "-m", "pip", "install", "--target", gpu_target,
                "-r", os.path.join(ROOT, "engine", "reelforge-gpu", "requirements.txt")]):
            print("[WARN] ReelForge optional GPU dependencies could not be installed.")
        from motion_engines import ready
        for engine in ("ft-motion", "ft-score", "reelforge-gpu"):
            print(engine, "ready" if ready(engine) else "unavailable in this environment")

    print("\n--- Verifying environment & control tests ---")
    rc = run([sys.executable, os.path.join(ROOT, "tools", "check_env.py")])
    if rc != 0:
        sys.exit(rc)
    node_bin = shutil.which("node")
    if not node_bin:
        sys.exit("Node.js bulunamadı; GenStudio izin denetimi doğrulanamadı.")
    for script in ("sync-rules.cjs", "test.cjs"):
        rc = run([node_bin, os.path.join(ROOT, "control", script)])
        if rc != 0:
            sys.exit(rc)


if __name__ == "__main__":
    main()
