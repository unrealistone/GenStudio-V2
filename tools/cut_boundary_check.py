#!/usr/bin/env python3
"""Verify cut boundaries and detect black frames / audio loudness issues via FFmpeg.

Inspired by browser-use/video-use (timeline_view self-eval) and Vibe-Editing-Agent-Skill.
Extracts frames around specified cut timestamps (+/- window) and runs FFmpeg blackdetect
and ebur128 audio checks so the agent can verify cuts before presenting a draft.
"""
import argparse
import json
import os
import re
import subprocess
import sys


def run_ffmpeg_stderr(cmd):
    proc = subprocess.run(cmd, stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True, encoding="utf-8", errors="replace")
    return proc.returncode, proc.stderr


def detect_black_frames(video_path, min_dur=0.1, pix_th=0.10):
    cmd = [
        "ffmpeg", "-hide_banner", "-i", video_path,
        "-vf", f"blackdetect=d={min_dur}:pix_th={pix_th}",
        "-an", "-f", "null", "-"
    ]
    _, stderr = run_ffmpeg_stderr(cmd)
    matches = re.findall(r"black_start:([\d.]+)\s+black_end:([\d.]+)\s+black_duration:([\d.]+)", stderr)
    return [{"start": float(s), "end": float(e), "duration": float(d)} for s, e, d in matches]


def measure_audio(video_path):
    cmd = [
        "ffmpeg", "-hide_banner", "-i", video_path,
        "-af", "ebur128=peak=true", "-vn", "-f", "null", "-"
    ]
    _, stderr = run_ffmpeg_stderr(cmd)
    i_match = re.search(r"I:\s*(-?[\d.]+)\s*LUFS", stderr)
    tp_match = re.search(r"Peak:\s*(-?[\d.]+)\s*dBFS", stderr)
    return {
        "integrated_lufs": float(i_match.group(1)) if i_match else None,
        "true_peak_dbfs": float(tp_match.group(1)) if tp_match else None,
    }


def extract_cut_frames(video_path, cut_sec, out_dir, window=1.0):
    saved = []
    offsets = [-window, -0.15, 0.0, 0.15, window]
    for idx, off in enumerate(offsets):
        ts = max(0.0, cut_sec + off)
        out_png = os.path.join(out_dir, f"cut_{cut_sec:06.2f}_{idx}_{off:+.2f}s.png")
        cmd = [
            "ffmpeg", "-hide_banner", "-loglevel", "error", "-y",
            "-ss", f"{ts:.3f}", "-i", video_path,
            "-frames:v", "1", out_png
        ]
        rc, _ = run_ffmpeg_stderr(cmd)
        if rc == 0 and os.path.exists(out_png):
            saved.append(out_png)
    return saved


def main():
    parser = argparse.ArgumentParser(description="Check cut boundaries, black frames, and EBU R128 audio health")
    parser.add_argument("video", help="Path to rendered MP4/MOV video")
    parser.add_argument("out_dir", help="Directory to save cut boundary frames and boundary_report.json")
    parser.add_argument("--cuts", default="", help="Comma-separated cut timestamps in seconds (e.g. 4.2,11.8,23.5)")
    parser.add_argument("--window", type=float, default=1.0, help="Seconds before/after each cut to sample (default: 1.0)")
    args = parser.parse_args()

    if not os.path.exists(args.video):
        print(f"Video not found: {args.video}", file=sys.stderr)
        sys.exit(1)

    os.makedirs(args.out_dir, exist_ok=True)
    black_frames = detect_black_frames(args.video)
    audio = measure_audio(args.video)

    cut_samples = {}
    if args.cuts.strip():
        for raw in args.cuts.split(","):
            raw = raw.strip()
            if not raw:
                continue
            ts = float(raw)
            cut_samples[f"{ts:.2f}s"] = extract_cut_frames(args.video, ts, args.out_dir, window=args.window)

    warnings = []
    if black_frames:
        warnings.append(f"Detected {len(black_frames)} black frame segment(s).")
    if audio["true_peak_dbfs"] is not None and audio["true_peak_dbfs"] > -0.5:
        warnings.append(f"Audio true peak too high: {audio['true_peak_dbfs']} dBFS (> -0.5).")
    if audio["integrated_lufs"] is not None and abs(audio["integrated_lufs"] - (-14.0)) > 2.5:
        warnings.append(f"Integrated loudness {audio['integrated_lufs']} LUFS deviates from -14 LUFS target.")

    report = {
        "video": os.path.abspath(args.video),
        "black_frames": black_frames,
        "audio": audio,
        "cut_samples": cut_samples,
        "warnings": warnings,
    }
    report_path = os.path.join(args.out_dir, "boundary_report.json")
    with open(report_path, "w", encoding="utf-8", newline="\n") as f:
        json.dump(report, f, indent=2, ensure_ascii=False)

    print(json.dumps({"report": report_path, "black_frames": len(black_frames), "audio": audio, "warnings": warnings}, ensure_ascii=False))


if __name__ == "__main__":
    main()
