#!/usr/bin/env python3
"""Hard quality gate for GenStudio images, audio, and video assets BEFORE render."""
import argparse
import json
import os
import re
import subprocess
import sys
import xml.etree.ElementTree as ET
from PIL import Image

IMAGE_EXTS = {".png", ".jpg", ".jpeg", ".webp", ".tif", ".tiff"}
AUDIO_EXTS = {".wav", ".mp3", ".m4a", ".aac", ".flac", ".ogg"}
VIDEO_EXTS = {".mp4", ".mov", ".mkv", ".webm"}
FRAME_SIZES = {"16:9": (1920, 1080), "9:16": (1080, 1920), "1:1": (1080, 1080), "4:5": (1080, 1350)}


def run(cmd: list[str]) -> subprocess.CompletedProcess:
    return subprocess.run(cmd, capture_output=True, text=True, check=False)


def probe(path: str) -> dict | None:
    res = run(["ffprobe", "-v", "error", "-print_format", "json", "-show_format", "-show_streams", path])
    if res.returncode != 0:
        return None
    try:
        return json.loads(res.stdout)
    except Exception:
        return None


def measure_lufs(path: str) -> dict | None:
    res = run([
        "ffmpeg", "-hide_banner", "-i", path,
        "-af", "loudnorm=I=-14:TP=-1.5:LRA=11:print_format=json",
        "-f", "null", "-",
    ])
    m = re.search(r"\{\s*\"input_i\"[\s\S]*?\}", res.stderr)
    if not m:
        return None
    try:
        return json.loads(m.group(0))
    except Exception:
        return None


def check_image(path: str, min_w: int, min_h: int, zoom: float, require_alpha: bool) -> dict:
    eff_w = int(round(min_w * zoom))
    eff_h = int(round(min_h * zoom))
    issues = []
    try:
        with Image.open(path) as im:
            w, h = im.size
            mode = im.mode
            im.verify()
    except Exception as e:
        return {"file": path, "type": "image", "pass": False, "issues": [f"corrupt_image: {e}"]}

    if w < eff_w or h < eff_h:
        issues.append(f"low_resolution: {w}x{h} < required {eff_w}x{eff_h} (zoom={zoom}x)")
    if require_alpha and "A" not in mode:
        issues.append(f"missing_alpha_channel: mode={mode}")
    return {"file": path, "type": "image", "width": w, "height": h, "mode": mode, "pass": not issues, "issues": issues}


def check_svg(path: str) -> dict:
    """Structural XML check only; never render/execute embedded SVG content."""
    try:
        node = ET.parse(path).getroot()
        if node.tag not in ("svg", "{http://www.w3.org/2000/svg}svg"):
            raise ValueError("not an SVG root")
        return {"file": path, "type": "vector", "pass": True,
                "issues": [], "view_box": node.get("viewBox"),
                "note": "Vector XML only; inspect rendered placement and visual quality separately."}
    except (OSError, ET.ParseError, ValueError) as exc:
        return {"file": path, "type": "vector", "pass": False, "issues": [f"invalid_svg: {exc}"]}


def check_audio(path: str, strict_sr: bool) -> dict:
    info = probe(path)
    if not info:
        return {"file": path, "type": "audio", "pass": False, "issues": ["ffprobe_failed"]}
    a = next((s for s in info.get("streams", []) if s.get("codec_type") == "audio"), None)
    if not a:
        return {"file": path, "type": "audio", "pass": False, "issues": ["no_audio_stream"]}
    dur = float(info.get("format", {}).get("duration") or 0.0)
    sr = int(a.get("sample_rate") or 0)
    ch = int(a.get("channels") or 0)
    issues = []
    if dur < 0.08:
        issues.append(f"too_short: {dur:.3f}s")
    if strict_sr and sr != 48000:
        issues.append(f"sample_rate_mismatch: {sr}Hz != 48000Hz (run audio_master.py)")
    lufs = measure_lufs(path)
    if lufs:
        try:
            inp_i = float(lufs.get("input_i", "-99"))
            inp_tp = float(lufs.get("input_tp", "-99"))
            if inp_i < -60.0:
                issues.append(f"near_silent: {inp_i:.1f} LUFS")
            if inp_tp > -0.2:
                issues.append(f"clipping_risk: true_peak={inp_tp:.2f} dBTP")
        except ValueError:
            pass
    return {
        "file": path, "type": "audio", "duration_sec": round(dur, 3),
        "sample_rate": sr, "channels": ch, "loudness": lufs, "pass": not issues, "issues": issues,
    }


def check_video(path: str, min_w: int, min_h: int) -> dict:
    info = probe(path)
    if not info:
        return {"file": path, "type": "video", "pass": False, "issues": ["ffprobe_failed"]}
    v = next((s for s in info.get("streams", []) if s.get("codec_type") == "video"), None)
    a = next((s for s in info.get("streams", []) if s.get("codec_type") == "audio"), None)
    if not v:
        return {"file": path, "type": "video", "pass": False, "issues": ["no_video_stream"]}
    w = int(v.get("width") or 0)
    h = int(v.get("height") or 0)
    dur = float(info.get("format", {}).get("duration") or 0.0)
    issues = []
    if dur < 0.1:
        issues.append(f"too_short: {dur:.3f}s")
    if w < min_w or h < min_h:
        issues.append(f"low_resolution: {w}x{h} < {min_w}x{min_h}")
    if a and int(a.get("sample_rate") or 0) not in (44100, 48000):
        issues.append(f"non_standard_audio_sr: {a.get('sample_rate')}Hz (must resample to 48000Hz!)")
    return {
        "file": path, "type": "video", "width": w, "height": h,
        "duration_sec": round(dur, 3), "has_audio": bool(a),
        "audio_sr": int(a.get("sample_rate")) if a and a.get("sample_rate") else None,
        "pass": not issues, "issues": issues,
    }


def collect_files(target: str) -> list[str]:
    if os.path.isfile(target):
        return [target]
    files = []
    for root, _, names in os.walk(target):
        for n in sorted(names):
            files.append(os.path.join(root, n))
    return files


def main() -> None:
    p = argparse.ArgumentParser(description="Validate asset resolution, audio sample rate, loudness, and integrity.")
    p.add_argument("target", help="File or directory to inspect")
    p.add_argument("--aspect", choices=list(FRAME_SIZES), default=None,
                   help="Full-frame target preset. Omit for mixed assets/integrity checks.")
    p.add_argument("--min-width", type=int, default=None, help="Required pixels at actual placement")
    p.add_argument("--min-height", type=int, default=None, help="Required pixels at actual placement")
    p.add_argument("--zoom", type=float, default=1.0, help="Planned Ken Burns / camera zoom factor (e.g. 1.15)")
    p.add_argument("--require-alpha", action="store_true", help="Require RGBA transparency on images")
    p.add_argument("--strict-sr", action="store_true", help="Fail audio if sample rate != 48000Hz")
    p.add_argument("--json", action="store_true")
    args = p.parse_args()
    frame_w, frame_h = FRAME_SIZES.get(args.aspect, (0, 0))
    min_w = args.min_width if args.min_width is not None else frame_w
    min_h = args.min_height if args.min_height is not None else frame_h
    if min_w < 0 or min_h < 0 or args.zoom <= 0:
        p.error("Invalid placement size or zoom")
    results = []
    for fp in collect_files(args.target):
        ext = os.path.splitext(fp)[1].lower()
        if ext in IMAGE_EXTS:
            results.append(check_image(fp, min_w, min_h, args.zoom, args.require_alpha))
        elif ext == ".svg":
            results.append(check_svg(fp))
        elif ext in AUDIO_EXTS:
            results.append(check_audio(fp, args.strict_sr))
        elif ext in VIDEO_EXTS:
            results.append(check_video(fp, min_w, min_h))

    failed = [r for r in results if not r["pass"]]
    summary = {"checked": len(results), "passed": len(results) - len(failed), "failed": len(failed), "min_placement": [min_w, min_h], "results": results}

    if args.json:
        print(json.dumps(summary, indent=2, ensure_ascii=False))
    else:
        for r in results:
            tag = "PASS" if r["pass"] else "FAIL"
            extra = "; ".join(r["issues"]) if r["issues"] else "OK"
            print(f"[{tag}] {os.path.basename(r['file'])} ({r['type']}) -> {extra}")
        print(f"\nGate result: {summary['passed']}/{summary['checked']} passed, {summary['failed']} failed.")

    if failed or not results:
        sys.exit(1)


if __name__ == "__main__":
    main()
