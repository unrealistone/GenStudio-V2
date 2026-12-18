#!/usr/bin/env python3
"""Pack word-level transcripts (faster-whisper words.json) into compact takes_packed.md.

Inspired by browser-use/video-use (MIT) and adapted for GenStudio's free local
faster-whisper pipeline. Breaks phrases on silence >= gap_sec (default 0.5s) or
speaker change, reducing raw JSON token usage by ~10x while keeping exact word
boundary timestamps for frame-accurate editing.
"""
import argparse
import glob
import json
import os
import sys


def load_words(json_path):
    with open(json_path, "r", encoding="utf-8") as f:
        data = json.load(f)
    if isinstance(data, list):
        return data
    if isinstance(data, dict):
        if "words" in data and isinstance(data["words"], list):
            return data["words"]
        if "segments" in data and isinstance(data["segments"], list):
            words = []
            for seg in data["segments"]:
                if isinstance(seg.get("words"), list):
                    for w in seg["words"]:
                        item = dict(w)
                        if "speaker" not in item and "speaker" in seg:
                            item["speaker"] = seg["speaker"]
                        words.append(item)
                else:
                    words.append({
                        "word": seg.get("text", "").strip(),
                        "start": seg.get("start", 0.0),
                        "end": seg.get("end", 0.0),
                        "speaker": seg.get("speaker", "S0"),
                    })
            return words
    return []


def pack_words(words, gap_sec=0.5):
    phrases = []
    cur_words = []
    cur_start = None
    cur_end = None
    cur_speaker = None

    for w in words:
        text = str(w.get("word") or w.get("text") or "").strip()
        if not text:
            continue
        start = float(w.get("start", 0.0))
        end = float(w.get("end", start))
        speaker = str(w.get("speaker") or "S0")

        if cur_words and (
            (start - cur_end) >= gap_sec or speaker != cur_speaker
        ):
            phrases.append((cur_start, cur_end, cur_speaker, " ".join(cur_words)))
            cur_words = []
            cur_start = None

        if cur_start is None:
            cur_start = start
            cur_speaker = speaker
        cur_end = max(cur_end or end, end)
        cur_words.append(text)

    if cur_words:
        phrases.append((cur_start, cur_end, cur_speaker, " ".join(cur_words)))
    return phrases


def format_take(name, phrases):
    duration = phrases[-1][1] if phrases else 0.0
    lines = [f"## {name}  (duration: {duration:.1f}s, {len(phrases)} phrases)"]
    for start, end, speaker, text in phrases:
        lines.append(f"  [{start:06.2f}-{end:06.2f}] {speaker} {text}")
    return "\n".join(lines)


def main():
    parser = argparse.ArgumentParser(description="Pack faster-whisper words.json into compact takes_packed.md")
    parser.add_argument("input_path", help="Path to a words.json file or a directory containing *.json transcripts")
    parser.add_argument("-o", "--out", default=None, help="Output markdown path (default: takes_packed.md next to input)")
    parser.add_argument("--gap", type=float, default=0.5, help="Silence gap threshold in seconds to split phrases (default: 0.5)")
    args = parser.parse_args()

    if os.path.isdir(args.input_path):
        files = sorted(glob.glob(os.path.join(args.input_path, "*.json")))
        out_path = args.out or os.path.join(args.input_path, "takes_packed.md")
    else:
        files = [args.input_path]
        out_path = args.out or os.path.join(os.path.dirname(os.path.abspath(args.input_path)), "takes_packed.md")

    if not files:
        print(f"No JSON transcript files found at {args.input_path}", file=sys.stderr)
        sys.exit(1)

    sections = ["# Packed Transcripts (phrase-level, word-boundary accurate)\n"]
    total_phrases = 0
    for fp in files:
        words = load_words(fp)
        phrases = pack_words(words, gap_sec=args.gap)
        total_phrases += len(phrases)
        take_name = os.path.splitext(os.path.basename(fp))[0]
        sections.append(format_take(take_name, phrases))

    os.makedirs(os.path.dirname(os.path.abspath(out_path)), exist_ok=True)
    with open(out_path, "w", encoding="utf-8", newline="\n") as f:
        f.write("\n\n".join(sections) + "\n")

    print(f"Packed {len(files)} file(s), {total_phrases} phrase(s) -> {out_path}")


if __name__ == "__main__":
    main()
