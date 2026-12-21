#!/usr/bin/env python3
"""Generate broadcast SRT/ASS or kinetic word-highlighted 9:16 ASS subtitles from words.json.

Input: words.json produced by `python tools/footage_sync.py transcribe`.
Supports Turkish UTF-8 characters cleanly and enforces Shorts/Reels 9:16 safe margins.
"""
import argparse
import json
import os


def fmt_ass_time(sec: float) -> str:
    cs = int(round(max(0.0, sec) * 100))
    h, rem = divmod(cs, 360000)
    m, rem = divmod(rem, 6000)
    s, cs = divmod(rem, 100)
    return f"{h}:{m:02d}:{s:02d}.{cs:02d}"


def hex_to_ass_bgr(hex_rgb: str, alpha_hex: str = "00") -> str:
    h = hex_rgb.lstrip("#")
    if len(h) != 6:
        raise ValueError(f"Expected 6-digit hex color, got {hex_rgb}")
    r, g, b = h[0:2], h[2:4], h[4:6]
    return f"&H{alpha_hex}{b}{g}{r}".upper()


def chunk_words(words: list[dict], max_words: int = 4, max_chars: int = 24) -> list[list[dict]]:
    chunks = []
    cur = []
    cur_len = 0
    for w in words:
        txt = (w.get("word") or "").strip()
        if not txt:
            continue
        if cur and (len(cur) >= max_words or cur_len + len(txt) + 1 > max_chars):
            chunks.append(cur)
            cur = []
            cur_len = 0
        cur.append(w)
        cur_len += len(txt) + 1
    if cur:
        chunks.append(cur)
    return chunks


def _discover_brand_defaults(out_ass: str, project: str | None = None) -> dict[str, str]:
    """Read Sahi/GenStudio color_script.json & type_script.json when available."""
    found: dict[str, str] = {}
    search_roots = []
    if project:
        search_roots.append(os.path.abspath(project))
    cur = os.path.dirname(os.path.abspath(out_ass))
    for _ in range(5):
        search_roots.append(cur)
        parent = os.path.dirname(cur)
        if parent == cur:
            break
        cur = parent
    for root in search_roots:
        if "primary_hex" not in found:
            cp = os.path.join(root, "color_script.json")
            if os.path.isfile(cp):
                try:
                    with open(cp, "r", encoding="utf-8") as f:
                        sc = json.load(f).get("subtitle_colors") or {}
                    for k in ("primary_hex", "highlight_hex", "outline_hex"):
                        if sc.get(k):
                            found[k] = str(sc[k])
                except (OSError, ValueError):
                    pass
        if "font" not in found:
            tp = os.path.join(root, "type_script.json")
            if os.path.isfile(tp):
                try:
                    with open(tp, "r", encoding="utf-8") as f:
                        tj = json.load(f)
                    fam = (tj.get("subtitle_font") or {}).get("family") or (tj.get("roles") or {}).get("sans")
                    if fam:
                        found["font"] = str(fam)
                except (OSError, ValueError):
                    pass
        if len(found) >= 4:
            break
    return found


def main() -> None:
    p = argparse.ArgumentParser(description="Build kinetic word-highlighted ASS subtitles from words.json.")
    p.add_argument("words_json", help="Path to words.json from footage_sync.py transcribe")
    p.add_argument("out_ass", help="Output .ass file path")
    p.add_argument("--project", default="", help="Optional project dir to auto-load color_script.json & type_script.json")
    p.add_argument("--aspect", choices=["16:9", "9:16"], default="9:16")
    p.add_argument("--font", default=None)
    p.add_argument("--primary-hex", default=None, help="Base text color (auto-loaded from color_script.json if omitted)")
    p.add_argument("--highlight-hex", default=None, help="Active spoken word color (auto-loaded from color_script.json if omitted)")
    p.add_argument("--outline-hex", default=None, help="Outline/shadow color (auto-loaded from color_script.json if omitted)")
    p.add_argument("--max-words", type=int, default=4)
    p.add_argument("--uppercase", action="store_true")
    args = p.parse_args()

    brand_defaults = _discover_brand_defaults(args.out_ass, args.project or None)
    args.font = args.font or brand_defaults.get("font") or "DejaVu Sans"
    args.primary_hex = args.primary_hex or brand_defaults.get("primary_hex") or "#F6F3EC"
    args.highlight_hex = args.highlight_hex or brand_defaults.get("highlight_hex") or "#F2B705"
    args.outline_hex = args.outline_hex or brand_defaults.get("outline_hex") or "#141414"

    with open(args.words_json, "r", encoding="utf-8") as f:
        data = json.load(f)
    words = data.get("words") or []
    if not words:
        raise RuntimeError("No word-level timestamps found in input JSON.")

    if args.aspect == "9:16":
        res_x, res_y = 1080, 1920
        font_size = 74
        margin_v = 470  # Stays cleanly above Shorts/Reels/TikTok bottom 22% UI chrome
        margin_lr = 90
        outline = 5
    else:
        res_x, res_y = 1920, 1080
        font_size = 54
        margin_v = 78
        margin_lr = 160
        outline = 3

    base_c = hex_to_ass_bgr(args.primary_hex)
    hi_c = hex_to_ass_bgr(args.highlight_hex)
    out_c = hex_to_ass_bgr(args.outline_hex)
    back_c = hex_to_ass_bgr("#000000", "88")

    header = [
        "[Script Info]",
        "ScriptType: v4.00+",
        f"PlayResX: {res_x}",
        f"PlayResY: {res_y}",
        "WrapStyle: 2",
        "ScaledBorderAndShadow: yes",
        "",
        "[V4+ Styles]",
        "Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding",
        f"Style: Default,{args.font},{font_size},{base_c},{hi_c},{out_c},{back_c},1,0,0,0,100,100,0,0,1,{outline},2,2,{margin_lr},{margin_lr},{margin_v},1",
        "",
        "[Events]",
        "Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text",
    ]

    chunks = chunk_words(words, max_words=args.max_words, max_chars=22 if args.aspect == "9:16" else 42)
    events = []
    for ch in chunks:
        for active_i, active_w in enumerate(ch):
            st = float(active_w["start"])
            en = float(active_w["end"])
            if active_i + 1 < len(ch):
                en = max(en, float(ch[active_i + 1]["start"]))
            if en <= st:
                en = st + 0.08
            parts = []
            for idx, w in enumerate(ch):
                txt = (w["word"] or "").strip()
                if args.uppercase:
                    txt = txt.upper()
                if idx == active_i:
                    parts.append(f"{{\\1c{hi_c}\\fscx108\\fscy108}}{txt}{{\\1c{base_c}\\fscx100\\fscy100}}")
                else:
                    parts.append(txt)
            events.append(f"Dialogue: 0,{fmt_ass_time(st)},{fmt_ass_time(en)},Default,,0,0,0,,{' '.join(parts)}")

    os.makedirs(os.path.dirname(os.path.abspath(args.out_ass)), exist_ok=True)
    with open(args.out_ass, "w", encoding="utf-8", newline="\n") as f:
        f.write("\n".join(header + events) + "\n")

    print(f"[OK] Wrote {len(events)} kinetic subtitle events ({args.aspect}) -> {args.out_ass}")
    print(f"Burn command: ffmpeg -i input.mp4 -vf \"ass={os.path.basename(args.out_ass)}\" -c:a copy output.mp4")


if __name__ == "__main__":
    main()
