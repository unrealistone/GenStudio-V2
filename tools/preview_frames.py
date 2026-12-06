#!/usr/bin/env python3
"""Pre-render single-frame preview & asset visual review board for GenStudio.

Lets the director and user inspect framing, resolution, typography, and style
in seconds BEFORE spending time on full renders.
"""
import argparse
import json
import math
import os
import shutil
import subprocess
import sys
from PIL import Image, ImageDraw, ImageFont

IMAGE_EXTS = {".png", ".jpg", ".jpeg", ".webp", ".tif", ".tiff"}


def run(cmd: list[str], cwd: str | None = None) -> subprocess.CompletedProcess:
    return subprocess.run(cmd, cwd=cwd, capture_output=True, text=True, check=False)


def build_image_board(images_dir: str, out_path: str, cols: int = 3, tile_w: int = 640, tile_h: int = 360) -> list[dict]:
    files = [
        os.path.join(images_dir, n)
        for n in sorted(os.listdir(images_dir))
        if os.path.splitext(n)[1].lower() in IMAGE_EXTS
    ]
    if not files:
        raise RuntimeError(f"No images found in {images_dir}")

    rows = math.ceil(len(files) / cols)
    pad = 16
    label_h = 36
    cell_w = tile_w + pad
    cell_h = tile_h + label_h + pad
    board = Image.new("RGB", (cols * cell_w + pad, rows * cell_h + pad), (22, 22, 24))
    draw = ImageDraw.Draw(board)
    font = ImageFont.load_default()

    meta = []
    for idx, fp in enumerate(files):
        r, c = divmod(idx, cols)
        x = pad + c * cell_w
        y = pad + r * cell_h
        with Image.open(fp) as im:
            ow, oh = im.size
            im_rgb = im.convert("RGB")
            im_rgb.thumbnail((tile_w, tile_h), Image.Resampling.LANCZOS)
            tw, th = im_rgb.size
            ox = x + (tile_w - tw) // 2
            oy = y + (tile_h - th) // 2
            draw.rectangle([x, y, x + tile_w, y + tile_h], fill=(38, 38, 42))
            board.paste(im_rgb, (ox, oy))
        # A review board cannot infer an asset's intended screen placement.
        status = "REVIEW"
        label = f"{idx+1}. {os.path.basename(fp)} | {ow}x{oh}"
        color = (205, 205, 210)
        draw.rectangle([x, y + tile_h, x + tile_w, y + tile_h + label_h], fill=(14, 14, 16))
        draw.text((x + 10, y + tile_h + 10), label[:84], fill=color, font=font)
        meta.append({"file": os.path.basename(fp), "width": ow, "height": oh, "status": status})

    os.makedirs(os.path.dirname(os.path.abspath(out_path)), exist_ok=True)
    board.save(out_path)
    return meta


def extract_video_frames(video_path: str, out_dir: str, times: list[float] | None, count: int) -> list[str]:
    os.makedirs(out_dir, exist_ok=True)
    probe = run([
        "ffprobe", "-v", "error", "-print_format", "json", "-show_format", video_path
    ])
    if probe.returncode != 0:
        raise RuntimeError(f"ffprobe failed: {probe.stderr}")
    dur = float(json.loads(probe.stdout).get("format", {}).get("duration") or 0.0)
    if not times:
        step = dur / max(count + 1, 2)
        times = [round(step * (i + 1), 2) for i in range(count)]
    saved = []
    for idx, t in enumerate(times, 1):
        t_clamped = max(0.0, min(t, max(0.0, dur - 0.05)))
        out = os.path.join(out_dir, f"frame_{idx:02d}_{t_clamped:.2f}s.png")
        run(["ffmpeg", "-y", "-ss", f"{t_clamped:.3f}", "-i", video_path, "-frames:v", "1", out])
        if os.path.exists(out):
            saved.append(out)
    if saved:
        build_image_board(out_dir, os.path.join(out_dir, "preview_board.png"), cols=min(3, len(saved)))
    return saved


def preview_hyperframes(project_dir: str, out_dir: str, fps: int = 10) -> dict:
    """Render a fast low-fps draft from a HyperFrames project and extract review frames."""
    os.makedirs(out_dir, exist_ok=True)
    npx = shutil.which("npx.cmd") or shutil.which("npx")
    if not npx:
        raise RuntimeError("npx not found on PATH.")
    draft_mp4 = os.path.join(out_dir, "draft_preview.mp4")
    res = run([npx, "--yes", "hyperframes", "render", "--fps", str(fps), "--output", draft_mp4], cwd=project_dir)
    if res.returncode != 0 or not os.path.exists(draft_mp4):
        raise RuntimeError(f"HyperFrames preview render failed:\n{res.stderr}\n{res.stdout}")
    frames = extract_video_frames(draft_mp4, out_dir, None, 6)
    return {"draft_mp4": draft_mp4, "frames": frames, "board": os.path.join(out_dir, "preview_board.png")}


def main() -> None:
    p = argparse.ArgumentParser(description="Build pre-render visual review boards and keyframe previews.")
    mode = p.add_mutually_exclusive_group(required=True)
    mode.add_argument("--images-dir", help="Directory of assets/illustrations to lay out on a labeled review board")
    mode.add_argument("--video", help="Video file to sample preview frames from")
    mode.add_argument("--hyperframes-dir", help="HyperFrames composition folder to fast-preview")
    p.add_argument("out_dir", help="Output directory for review board & frames")
    p.add_argument("--times", default="", help="Comma-separated timestamps in seconds (for --video)")
    p.add_argument("--count", type=int, default=6, help="Number of sampled frames if --times not set")
    p.add_argument("--cols", type=int, default=3)
    args = p.parse_args()

    os.makedirs(args.out_dir, exist_ok=True)
    if args.images_dir:
        board = os.path.join(args.out_dir, "asset_board.png")
        meta = build_image_board(args.images_dir, board, cols=args.cols)
        print(json.dumps({"board": board, "assets": meta}, indent=2, ensure_ascii=False))
    elif args.video:
        times = [float(x.strip()) for x in args.times.split(",") if x.strip()] if args.times else None
        frames = extract_video_frames(args.video, args.out_dir, times, args.count)
        print(json.dumps({"frames": frames, "board": os.path.join(args.out_dir, "preview_board.png")}, indent=2, ensure_ascii=False))
    else:
        info = preview_hyperframes(args.hyperframes_dir, args.out_dir)
        print(json.dumps(info, indent=2, ensure_ascii=False))


if __name__ == "__main__":
    main()
