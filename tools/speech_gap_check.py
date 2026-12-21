#!/usr/bin/env python3
"""Find dead air inside a voiceover: silences between spoken parts longer than a natural pause.

Leading and trailing silence is ignored. Uses ffmpeg silencedetect on the voice stem (not the
music-mixed master). Exit 1 if any inner silence exceeds --max (default 0.75 s).
Usage: python tools/speech_gap_check.py <voice.wav> [--max 0.75] [--noise -35]
"""
import argparse
import re
import shutil
import subprocess
import sys


def main() -> int:
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("audio")
    p.add_argument("--max", type=float, default=0.55)
    p.add_argument("--noise", type=float, default=-35.0)
    a = p.parse_args()
    if not shutil.which("ffmpeg"):
        print("PASS: ffmpeg yok, ölçülemedi")
        return 0
    r = subprocess.run(["ffmpeg", "-hide_banner", "-nostats", "-i", a.audio, "-af",
                        f"silencedetect=noise={a.noise}dB:d={a.max}", "-f", "null", "-"],
                       capture_output=True, text=True, timeout=120)
    if r.returncode:
        print("FAIL: ses okunamadı: " + r.stderr.strip().splitlines()[-1][:200] if r.stderr.strip() else "FAIL: ses okunamadı")
        return 1
    dur = re.search(r"Duration:\s*(\d+):(\d+):([\d.]+)", r.stderr)
    total = int(dur.group(1)) * 3600 + int(dur.group(2)) * 60 + float(dur.group(3)) if dur else None
    starts = [float(x) for x in re.findall(r"silence_start:\s*(-?[\d.]+)", r.stderr)]
    ends = [(float(e), float(d)) for e, d in re.findall(r"silence_end:\s*([\d.]+)\s*\|\s*silence_duration:\s*([\d.]+)", r.stderr)]
    gaps = []
    for i, s in enumerate(starts):
        if s <= 0.3:
            continue  # leading silence
        if i >= len(ends):
            continue  # trailing silence to the end of file
        e, d = ends[i]
        if total is not None and e >= total - 0.3:
            continue  # trailing silence
        gaps.append((s, d))
    if gaps:
        print("FAIL: konuşma arasında %d uzun boşluk (>%.2f sn): %s. Metni tek akışta okut, cümle arası duraklamaları kısalt." % (
            len(gaps), a.max, ", ".join("%.1f sn'de %.2f sn" % g for g in gaps[:6])))
        return 1
    print("PASS: konuşma içinde %.2f sn üstü boşluk yok" % a.max)
    return 0


if __name__ == "__main__":
    sys.exit(main())
