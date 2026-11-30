#!/usr/bin/env python3
"""Screen-recording & talking-head analysis, word-level transcription, rough-cut, and sync engine.

Subcommands:
  analyze   : Detect UI/scene changes via PySceneDetect + export timestamped action log & review sheet.
  transcribe: CPU-safe faster-whisper word-level transcription -> words.json + .srt + transcript.txt.
  rough-cut : Run auto-editor with genre-safe margins -> MP4, DaVinci Resolve (.fcpxml), or Premiere (.xml).
  sync-exec : Execute a JSON segment sync plan (trim / speed-ramp / freeze-hold) deterministically via FFmpeg.
"""
import argparse
import json
import os
import shutil
import subprocess
import sys


def run(cmd: list[str]) -> subprocess.CompletedProcess:
    return subprocess.run(cmd, capture_output=True, text=True, check=False)


def fmt_srt_time(sec: float) -> str:
    ms = int(round(max(0.0, sec) * 1000))
    h, rem = divmod(ms, 3600000)
    m, rem = divmod(rem, 60000)
    s, ms = divmod(rem, 1000)
    return f"{h:02d}:{m:02d}:{s:02d},{ms:03d}"


def cmd_analyze(args: argparse.Namespace) -> None:
    from scenedetect import open_video, SceneManager
    from scenedetect.detectors import ContentDetector

    os.makedirs(args.out_dir, exist_ok=True)
    video = open_video(args.video)
    sm = SceneManager()
    sm.add_detector(ContentDetector(threshold=args.threshold))
    sm.detect_scenes(video)
    scenes = sm.get_scene_list()

    # Fallback: if a screen recording has subtle UI clicks and 0 hard cuts, sample every interval seconds
    probe = run(["ffprobe", "-v", "error", "-print_format", "json", "-show_format", args.video])
    dur = float(json.loads(probe.stdout).get("format", {}).get("duration") or 0.0) if probe.returncode == 0 else 0.0

    events = []
    if scenes:
        for i, (start, end) in enumerate(scenes, 1):
            st = round(start.get_seconds(), 3)
            en = round(end.get_seconds(), 3)
            mid = round((st + en) / 2.0, 3)
            kf = os.path.join(args.out_dir, f"scene_{i:03d}_{mid:.2f}s.png")
            run(["ffmpeg", "-y", "-ss", f"{mid:.3f}", "-i", args.video, "-frames:v", "1", kf])
            events.append({"scene": i, "start": st, "end": en, "duration": round(en - st, 3), "keyframe": os.path.basename(kf), "action_note": ""})
    else:
        step = max(1.0, args.fallback_interval)
        t = 0.0
        i = 1
        while t < max(dur, 0.5):
            en = min(dur, t + step)
            kf = os.path.join(args.out_dir, f"scene_{i:03d}_{t:.2f}s.png")
            run(["ffmpeg", "-y", "-ss", f"{t:.3f}", "-i", args.video, "-frames:v", "1", kf])
            events.append({"scene": i, "start": round(t, 3), "end": round(en, 3), "duration": round(en - t, 3), "keyframe": os.path.basename(kf), "action_note": ""})
            t += step
            i += 1

    log_path = os.path.join(args.out_dir, "action_log.json")
    payload = {"source": os.path.abspath(args.video), "duration_sec": round(dur, 3), "events": events}
    with open(log_path, "w", encoding="utf-8", newline="\n") as f:
        json.dump(payload, f, indent=2, ensure_ascii=False)
    print(f"[OK] Detected {len(events)} scenes/segments -> {log_path}")


def cmd_transcribe(args: argparse.Namespace) -> None:
    from faster_whisper import WhisperModel

    os.makedirs(args.out_dir, exist_ok=True)
    model = WhisperModel(args.model, device="cpu", compute_type="int8")
    segments_gen, info = model.transcribe(
        args.audio,
        language=args.language or None,
        vad_filter=True,
        word_timestamps=True,
    )
    segments = []
    words = []
    srt_lines = []
    txt_lines = []
    for idx, seg in enumerate(segments_gen, 1):
        seg_words = []
        for w in seg.words or []:
            item = {"word": w.word.strip(), "start": round(w.start, 3), "end": round(w.end, 3), "prob": round(w.probability, 3)}
            seg_words.append(item)
            words.append(item)
        text = seg.text.strip()
        segments.append({"id": idx, "start": round(seg.start, 3), "end": round(seg.end, 3), "text": text, "words": seg_words})
        srt_lines.append(f"{idx}\n{fmt_srt_time(seg.start)} --> {fmt_srt_time(seg.end)}\n{text}\n")
        txt_lines.append(f"[{seg.start:07.2f} - {seg.end:07.2f}] {text}")

    words_path = os.path.join(args.out_dir, "words.json")
    with open(words_path, "w", encoding="utf-8", newline="\n") as f:
        json.dump({
            "source": os.path.abspath(args.audio),
            "language": info.language,
            "duration_sec": round(info.duration, 3),
            "segments": segments,
            "words": words,
        }, f, indent=2, ensure_ascii=False)

    srt_path = os.path.join(args.out_dir, "captions.srt")
    with open(srt_path, "w", encoding="utf-8", newline="\n") as f:
        f.write("\n".join(srt_lines))

    txt_path = os.path.join(args.out_dir, "transcript.txt")
    with open(txt_path, "w", encoding="utf-8", newline="\n") as f:
        f.write("\n".join(txt_lines) + "\n")

    print(f"[OK] Transcribed {len(words)} words ({info.language}, {info.duration:.2f}s) -> {words_path}, {srt_path}")


def cmd_rough_cut(args: argparse.Namespace) -> None:
    ae = shutil.which("auto-editor")
    if not ae:
        print("auto-editor not installed. Run: pip install auto-editor", file=sys.stderr)
        sys.exit(2)
    os.makedirs(os.path.dirname(os.path.abspath(args.output)), exist_ok=True)
    cmd = [ae, args.input, "--margin", args.margin, "--edit", f"audio:threshold={args.threshold}", "-o", args.output]
    if args.export != "default":
        cmd.extend(["--export", args.export])
    res = run(cmd)
    if res.returncode != 0:
        print(res.stderr or res.stdout, file=sys.stderr)
        sys.exit(res.returncode)
    print(f"[OK] Auto-editor rough cut saved -> {args.output}")


def cmd_sync_exec(args: argparse.Namespace) -> None:
    """Execute a deterministic JSON segment sync plan onto raw video.

    JSON format:
    {
      "source": "raw/screen.mp4",
      "fps": 30,
      "width": 1920,
      "height": 1080,
      "segments": [
        {"start": 0.0, "end": 4.0, "speed": 1.0, "freeze_end": 0.0},
        {"start": 4.0, "end": 12.0, "speed": 2.5, "freeze_end": 0.5}
      ]
    }
    """
    with open(args.plan, "r", encoding="utf-8") as f:
        plan = json.load(f)

    src = plan["source"]
    if not os.path.isabs(src):
        src = os.path.join(os.path.dirname(os.path.abspath(args.plan)), src)
    fps = int(plan.get("fps", 30))
    w = int(plan.get("width", 1920))
    h = int(plan.get("height", 1080))
    segs = plan.get("segments") or []
    if not segs:
        raise ValueError("Sync plan has no segments.")

    filter_parts = []
    concat_inputs = []
    for idx, seg in enumerate(segs):
        st = float(seg["start"])
        en = float(seg["end"])
        spd = max(0.25, float(seg.get("speed", 1.0)))
        freeze = max(0.0, float(seg.get("freeze_end", 0.0)))
        chain = [
            f"trim=start={st:.3f}:end={en:.3f}",
            "setpts=PTS-STARTPTS",
            f"setpts=PTS/{spd:.4f}",
            f"fps={fps}",
            f"scale={w}:{h}:force_original_aspect_ratio=decrease",
            f"pad={w}:{h}:(ow-iw)/2:(oh-ih)/2",
            "setsar=1",
        ]
        if freeze > 0.01:
            chain.append(f"tpad=stop_mode=clone:stop_duration={freeze:.3f}")
        filter_parts.append(f"[0:v]{','.join(chain)}[v{idx}]")
        concat_inputs.append(f"[v{idx}]")

    fc = ";".join(filter_parts) + f";{''.join(concat_inputs)}concat=n={len(segs)}:v=1:a=0[vout]"
    os.makedirs(os.path.dirname(os.path.abspath(args.output)), exist_ok=True)
    cmd = [
        "ffmpeg", "-y", "-i", src,
        "-filter_complex", fc,
        "-map", "[vout]",
        "-c:v", "libx264", "-preset", "medium", "-crf", "18", "-pix_fmt", "yuv420p",
        args.output,
    ]
    res = run(cmd)
    if res.returncode != 0:
        print(res.stderr, file=sys.stderr)
        sys.exit(res.returncode)
    print(f"[OK] Synced video rendered ({len(segs)} segments) -> {args.output}")


def main() -> None:
    p = argparse.ArgumentParser(description="GenStudio footage analysis, transcription, rough-cut & sync.")
    sub = p.add_subparsers(dest="cmd", required=True)

    pa = sub.add_parser("analyze", help="Detect scene/UI changes and build action_log.json")
    pa.add_argument("video")
    pa.add_argument("out_dir")
    pa.add_argument("--threshold", type=float, default=18.0)
    pa.add_argument("--fallback-interval", type=float, default=3.0)
    pa.set_defaults(func=cmd_analyze)

    pt = sub.add_parser("transcribe", help="Extract word-level timestamps with CPU faster-whisper")
    pt.add_argument("audio")
    pt.add_argument("out_dir")
    pt.add_argument("--language", default="", help="e.g. tr, en (empty = auto)")
    pt.add_argument("--model", default="base", help="tiny, base, small, medium")
    pt.set_defaults(func=cmd_transcribe)

    pr = sub.add_parser("rough-cut", help="Remove silence via auto-editor or export Resolve/Premiere timeline")
    pr.add_argument("input")
    pr.add_argument("output")
    pr.add_argument("--margin", default="0.18s")
    pr.add_argument("--threshold", default="0.04")
    pr.add_argument("--export", choices=["default", "resolve", "premiere", "final-cut-pro", "shotcut"], default="default")
    pr.set_defaults(func=cmd_rough_cut)

    ps = sub.add_parser("sync-exec", help="Execute JSON speed-ramp/trim/freeze sync plan via FFmpeg")
    ps.add_argument("plan")
    ps.add_argument("output")
    ps.set_defaults(func=cmd_sync_exec)

    args = p.parse_args()
    args.func(args)


if __name__ == "__main__":
    main()
