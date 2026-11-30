#!/usr/bin/env python3
"""Generate visual contact sheet, key frames, and EBU R128 loudness metrics for critic review."""
import argparse
import json
import os
import re
import subprocess
import sys


def run(cmd: list[str]) -> subprocess.CompletedProcess:
    return subprocess.run(cmd, capture_output=True, text=True, check=False)


def probe(video_path: str) -> dict:
    res = run([
        "ffprobe", "-v", "error", "-print_format", "json",
        "-show_format", "-show_streams", video_path
    ])
    if res.returncode != 0:
        raise RuntimeError(f"ffprobe failed: {res.stderr}")
    return json.loads(res.stdout)


def measure_audio(video_path: str) -> dict | None:
    res = run([
        "ffmpeg", "-hide_banner", "-i", video_path,
        "-af", "loudnorm=I=-14:TP=-1.5:LRA=11:print_format=json",
        "-f", "null", "-"
    ])
    m = re.search(r"\{\s*\"input_i\"[\s\S]*?\}", res.stderr)
    if not m:
        return None
    try:
        return json.loads(m.group(0))
    except Exception:
        return None


def main() -> None:
    p = argparse.ArgumentParser(description="Build GenStudio critic verification pack.")
    p.add_argument("video", help="Path to rendered video")
    p.add_argument("out_dir", help="Directory for contact sheet, keyframes, and report.json")
    p.add_argument("--cols", type=int, default=4)
    p.add_argument("--rows", type=int, default=3)
    args = p.parse_args()

    os.makedirs(args.out_dir, exist_ok=True)
    info = probe(args.video)
    duration = float(info.get("format", {}).get("duration", 0.0))
    v_stream = next((s for s in info.get("streams", []) if s.get("codec_type") == "video"), {})
    a_stream = next((s for s in info.get("streams", []) if s.get("codec_type") == "audio"), None)

    total_tiles = args.cols * args.rows
    fps_val = max(0.1, total_tiles / max(duration, 1.0))
    sheet_path = os.path.join(args.out_dir, "contact_sheet.png")
    vf = (
        f"fps={fps_val:.4f},scale=480:-1,"
        f"drawtext=text='%{{pts\\:hms}}':x=10:y=10:fontsize=20:fontcolor=white:box=1:boxcolor=black@0.65,"
        f"tile={args.cols}x{args.rows}"
    )
    sheet_res = run(["ffmpeg", "-y", "-i", args.video, "-vf", vf, "-frames:v", "1", sheet_path])
    if sheet_res.returncode != 0:
        # Fallback without drawtext if fontconfig is unavailable
        vf_simple = f"fps={fps_val:.4f},scale=480:-1,tile={args.cols}x{args.rows}"
        run(["ffmpeg", "-y", "-i", args.video, "-vf", vf_simple, "-frames:v", "1", sheet_path])

    key_times = sorted(set([
        min(0.8, max(0.0, duration * 0.05)),
        duration * 0.35,
        duration * 0.68,
        max(0.0, duration - 1.2),
    ]))
    keyframes = []
    for idx, t in enumerate(key_times):
        kf = os.path.join(args.out_dir, f"keyframe_{idx+1}_{t:.1f}s.png")
        run(["ffmpeg", "-y", "-ss", f"{t:.3f}", "-i", args.video, "-frames:v", "1", kf])
        if os.path.exists(kf):
            keyframes.append(kf)

    loudness = measure_audio(args.video) if a_stream else None
    audio_sr = int(a_stream.get("sample_rate")) if a_stream and a_stream.get("sample_rate") else None
    warnings = []
    if a_stream and audio_sr not in (44100, 48000):
        warnings.append(f"AUDIO_SAMPLE_RATE_RISK: {audio_sr}Hz (re-master via tools/audio_master.py to 48000Hz!)")
    if int(v_stream.get("width") or 0) < 1080:
        warnings.append(f"LOW_RESOLUTION_VIDEO: {v_stream.get('width')}x{v_stream.get('height')}")
    report = {
        "video": os.path.abspath(args.video),
        "size_bytes": os.path.getsize(args.video),
        "duration_sec": round(duration, 3),
        "width": v_stream.get("width"),
        "height": v_stream.get("height"),
        "fps": v_stream.get("r_frame_rate"),
        "has_audio": bool(a_stream),
        "audio_sample_rate": audio_sr,
        "loudness": loudness,
        "warnings": warnings,
        "contact_sheet": sheet_path if os.path.exists(sheet_path) else None,
        "keyframes": keyframes,
    }
    report_path = os.path.join(args.out_dir, "report.json")
    with open(report_path, "w", encoding="utf-8") as f:
        json.dump(report, f, indent=2, ensure_ascii=False)
    print(json.dumps(report, indent=2, ensure_ascii=False))


if __name__ == "__main__":
    main()
