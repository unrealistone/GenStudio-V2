#!/usr/bin/env python3
"""Measure the finished video, whatever produced it.

  python tools/design_check.py <video.mp4> [--sheet contact_sheet.jpg]

Fails when the picture stands still longer than the limit (a slide, not motion).
Also writes a contact sheet so a person can look at the whole video at once.
Taste, layout repetition and beat sync are not measured here.
"""
from __future__ import annotations
import argparse
import json
import subprocess
import sys
from pathlib import Path

import numpy as np

FPS = 5
W, H = 90, 160
MAX_STILL_SECONDS = 3.0
OUTRO_SECONDS = 3.0      # a held logo at the very end is intentional
CHANGED_PIXELS = 0.005   # share of pixels that must change to count as motion
GRAY_STEP = 12           # smaller differences are grain and compression noise


def frames(video):
    raw = subprocess.run(["ffmpeg", "-v", "error", "-i", str(video), "-vf",
                          f"fps={FPS},scale={W}:{H},format=gray", "-f", "rawvideo", "-"],
                         capture_output=True, check=True, timeout=600).stdout
    return np.frombuffer(raw, np.uint8).reshape(-1, H, W).astype(np.int16)


def longest_still(x):
    """(seconds, start time) of the longest run without visible change."""
    if len(x) < 2:
        return 0.0, 0.0
    changed = (np.abs(np.diff(x, axis=0)) > GRAY_STEP).mean(axis=(1, 2))
    body = changed[:max(1, len(changed) - int(OUTRO_SECONDS * FPS))]
    best = run = end = 0
    for i, share in enumerate(body):
        run = run + 1 if share < CHANGED_PIXELS else 0
        if run > best:
            best, end = run, i + 1
    return best / FPS, (end - best) / FPS


def contact_sheet(video, target, duration):
    step = max(0.5, duration / 24)
    Path(target).parent.mkdir(parents=True, exist_ok=True)
    subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", str(video), "-vf",
                    f"fps=1/{step:.3f},scale=270:-2,tile=6x4", "-frames:v", "1", str(target)],
                   check=True, timeout=600)


def check(video, sheet=None):
    x = frames(video)
    seconds, start = longest_still(x)
    errors = []
    if seconds > MAX_STILL_SECONDS:
        errors.append(f"STILL_PICTURE: görüntü {start:.1f}. saniyeden itibaren {seconds:.1f} sn hareketsiz "
                      f"(sınır {MAX_STILL_SECONDS:.0f} sn).")
    if sheet:
        contact_sheet(video, sheet, len(x) / FPS)
    return {"ok": not errors, "longest_still_seconds": seconds, "errors": errors,
            "sheet": str(sheet) if sheet else None}


def main(argv=None):
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("video")
    p.add_argument("--sheet")
    a = p.parse_args(argv)
    result = check(a.video, a.sheet)
    print(json.dumps(result, ensure_ascii=False))
    return 0 if result["ok"] else 1


if __name__ == "__main__":
    sys.exit(main())
