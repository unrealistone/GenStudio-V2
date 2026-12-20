#!/usr/bin/env python3
"""Check an ASS/SRT subtitle file against the genstudio-subtitles rules.

Checks: UTF-8 readable with Turkish characters intact (no mojibake), events present,
ASS resolution matches the target aspect, 9:16 bottom margin keeps clear of the bottom
22% UI area, short lines for vertical video.
Usage: python tools/subtitle_check.py <file.ass|file.srt> [--aspect 9:16|16:9]
"""
import argparse
import re
import sys

MOJIBAKE = re.compile(r"Ã.|Ä.|Å.|Ä±|ÅŸ|Ã§|Ã¶|Ã¼|ÄŸ|\ufffd")


def main() -> int:
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("file")
    p.add_argument("--aspect", choices=["9:16", "16:9"], default=None)
    a = p.parse_args()
    try:
        text = open(a.file, encoding="utf-8-sig").read()
    except (OSError, UnicodeDecodeError) as e:
        print(f"FAIL: dosya UTF-8 okunamadı: {e}")
        return 1
    problems = []
    if MOJIBAKE.search(text):
        problems.append("Türkçe karakterler bozuk (mojibake); dosyayı UTF-8 ile yeniden üret")
    if a.file.lower().endswith(".ass"):
        events = [l for l in text.splitlines() if l.startswith("Dialogue:")]
        if not events:
            problems.append("altyazı satırı (Dialogue) yok")
        rx = re.search(r"^PlayResX:\s*(\d+)", text, re.M)
        ry = re.search(r"^PlayResY:\s*(\d+)", text, re.M)
        if not rx or not ry:
            problems.append("PlayResX/PlayResY yok")
        else:
            w, h = int(rx.group(1)), int(ry.group(1))
            vertical = h > w
            if a.aspect == "9:16" and not vertical:
                problems.append(f"çözünürlük {w}x{h} dikey değil; --aspect 9:16 ile üret")
            if a.aspect == "16:9" and vertical:
                problems.append(f"çözünürlük {w}x{h} yatay değil; --aspect 16:9 ile üret")
            # Style fields: Name ... MarginL, MarginR, MarginV, Encoding -> MarginV is the 22nd field.
            style = re.search(r"^Style:\s*(.*)$", text, re.M)
            fields = [f.strip() for f in style.group(1).split(",")] if style else []
            margin_v = int(fields[21]) if len(fields) >= 22 and fields[21].isdigit() else None
            if vertical and margin_v is not None and margin_v < 0.22 * h:
                problems.append(f"alt boşluk MarginV={margin_v} < %22 ({int(0.22 * h)}); dikeyde alt UI alanına biniyor")
            if vertical:
                long_lines = [l for l in events if len(re.sub(r"\{[^}]*\}", "", l.split(",", 9)[-1])) > 32]
                if long_lines:
                    problems.append(f"{len(long_lines)} satır dikey video için uzun (>32 karakter)")
    else:
        if not re.search(r"\d\d:\d\d:\d\d[,.]\d{3}\s*-->\s*\d\d:\d\d:\d\d[,.]\d{3}", text):
            problems.append("zaman kodlu altyazı satırı yok")
    for x in problems:
        print("FAIL: " + x)
    if not problems:
        print("PASS: " + a.file)
    return 1 if problems else 0


if __name__ == "__main__":
    sys.exit(main())
