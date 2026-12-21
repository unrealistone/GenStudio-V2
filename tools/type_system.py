#!/usr/bin/env python3
"""Sahi Masterbrand & GenStudio deterministic local-foundry typography engine.

Scans `brands/<brand>/fonts/` (or custom `--fonts-dir`), verifies 12/12 Turkish
OpenType `cmap` coverage (`ÇçĞğİıÖöŞşÜü`) directly in binary `.otf`/`.ttf` files
(automatically excluding Trial/subset files missing Turkish glyphs), selects the
Sahi 3-core anchor trio + optional content/mood guest display font, and writes:
  - `type_script.json`
  - `typography.css` (100% offline local `@font-face` + modular scale + Turkish `locl` rules)
"""
from __future__ import annotations

import argparse
import json
import os
import re
import struct
import sys
from pathlib import Path
from typing import Any


REPO_ROOT = Path(__file__).resolve().parent.parent
DEFAULT_FONTS_DIR = REPO_ROOT / "brands" / "sahi" / "fonts"
TR_CHARS = "ÇçĞğİıÖöŞşÜü"
TR_CODES = [ord(c) for c in TR_CHARS]


# ---------------------------------------------------------------------------
# 1. Binary OpenType `cmap` Turkish glyph verifier (zero external deps)
# ---------------------------------------------------------------------------

def check_turkish_cmap(font_path: Path) -> tuple[bool, str]:
    """Return (is_full_turkish, missing_chars) by parsing OpenType cmap format 4/12."""
    try:
        data = font_path.read_bytes()
    except OSError:
        return (False, TR_CHARS)
    if len(data) < 12 or data[:4] not in (b"\x00\x01\x00\x00", b"OTTO", b"true"):
        return (False, TR_CHARS)

    num_tables = struct.unpack(">H", data[4:6])[0]
    cmap_off = None
    for i in range(num_tables):
        off = 12 + i * 16
        if off + 16 > len(data):
            break
        if data[off : off + 4] == b"cmap":
            cmap_off = struct.unpack(">I", data[off + 8 : off + 12])[0]
            break
    if cmap_off is None or cmap_off + 4 > len(data):
        return (False, TR_CHARS)

    num_sub = struct.unpack(">H", data[cmap_off + 2 : cmap_off + 4])[0]
    found: set[int] = set()
    for i in range(num_sub):
        rec = cmap_off + 4 + i * 8
        if rec + 8 > len(data):
            break
        _, _, sub_rel = struct.unpack(">HHI", data[rec : rec + 8])
        sub_off = cmap_off + sub_rel
        if sub_off + 14 > len(data):
            continue
        fmt = struct.unpack(">H", data[sub_off : sub_off + 2])[0]
        if fmt == 4:
            seg_count_x2 = struct.unpack(">H", data[sub_off + 6 : sub_off + 8])[0]
            seg_count = seg_count_x2 // 2
            end_off = sub_off + 14
            start_off = end_off + seg_count_x2 + 2
            if start_off + seg_count_x2 > len(data):
                continue
            for s in range(seg_count):
                end_c = struct.unpack(">H", data[end_off + 2 * s : end_off + 2 * s + 2])[0]
                start_c = struct.unpack(">H", data[start_off + 2 * s : start_off + 2 * s + 2])[0]
                if start_c == 0xFFFF:
                    continue
                for cp in TR_CODES:
                    if start_c <= cp <= end_c:
                        found.add(cp)
        elif fmt == 12:
            if sub_off + 16 > len(data):
                continue
            n_groups = struct.unpack(">I", data[sub_off + 12 : sub_off + 16])[0]
            g_off = sub_off + 16
            for g in range(n_groups):
                pos = g_off + 12 * g
                if pos + 12 > len(data):
                    break
                st, en, _ = struct.unpack(">III", data[pos : pos + 12])
                for cp in TR_CODES:
                    if st <= cp <= en:
                        found.add(cp)

    missing = "".join(c for c in TR_CHARS if ord(c) not in found)
    return (len(missing) == 0, missing)


# ---------------------------------------------------------------------------
# 2. Local foundry scanner & weight/style classifier
# ---------------------------------------------------------------------------

def infer_weight_and_style(filename: str) -> tuple[int, str, bool]:
    """Return (css_weight, css_style, is_condensed)."""
    low = filename.lower()
    is_italic = any(tok in low for tok in ("italic", "oblique", "kursiv"))
    is_cond = "cond" in low or "schmal" in low
    style = "italic" if is_italic else "normal"

    # Ordered specific -> general
    if "black" in low or "extrafett" in low or "super" in low:
        weight = 900
    elif "extrabold" in low or "heavy" in low or "dreiviertelfett" in low:
        weight = 800
    elif "semibold" in low or "demi" in low or "halbfett" in low:
        weight = 600
    elif "bold" in low or "fett" in low:
        weight = 700
    elif "medium" in low or "kraftig" in low:
        weight = 500
    elif "extralight" in low or "thin" in low or "air" in low:
        weight = 200
    elif "light" in low or "leicht" in low:
        weight = 300
    else:
        weight = 400
    return (weight, style, is_cond)


def scan_foundry_library(fonts_dir: Path) -> dict[str, dict[str, Any]]:
    """Scan subdirectories under fonts_dir and keep only 12/12 Turkish-verified faces."""
    library: dict[str, dict[str, Any]] = {}
    if not fonts_dir.exists():
        return library

    for folder in sorted(p for p in fonts_dir.iterdir() if p.is_dir()):
        family = folder.name
        faces: list[dict[str, Any]] = []
        skipped_trial = 0
        seen_slots: set[tuple[int, str]] = set()

        # Prefer non-`web/` duplicates and non-`OVERVIEW` demo files
        candidates = sorted(
            list(folder.rglob("*.otf")) + list(folder.rglob("*.ttf")),
            key=lambda p: (
                1 if "web" in [x.lower() for x in p.parts] else 0,
                1 if "overview" in p.name.lower() else 0,
                1 if "cond" in p.name.lower() and "condensed" not in family.lower() else 0,
                p.name.lower(),
            ),
        )
        for fp in candidates:
            if "overview" in fp.name.lower():
                continue
            ok_tr, missing = check_turkish_cmap(fp)
            if not ok_tr:
                skipped_trial += 1
                continue
            weight, style, is_cond = infer_weight_and_style(fp.stem)
            # Keep standard-width slots for non-condensed families
            if is_cond and "condensed" not in family.lower():
                continue
            slot = (weight, style)
            if slot in seen_slots:
                continue
            seen_slots.add(slot)
            faces.append({
                "path": str(fp.resolve()),
                "rel_from_repo": str(fp.resolve().relative_to(REPO_ROOT)).replace("\\", "/")
                if fp.resolve().is_relative_to(REPO_ROOT)
                else str(fp.resolve()).replace("\\", "/"),
                "format": "opentype" if fp.suffix.lower() == ".otf" else "truetype",
                "weight": weight,
                "style": style,
            })

        library[family] = {
            "family": family,
            "turkish_verified": len(faces) > 0,
            "face_count": len(faces),
            "skipped_non_turkish": skipped_trial,
            "faces": sorted(faces, key=lambda x: (x["style"], x["weight"])),
        }
    return library


# ---------------------------------------------------------------------------
# 3. Sahi Domain / Mood Typography Routing
# ---------------------------------------------------------------------------

DOMAIN_GUEST_PREFS: dict[str, dict[str, Any]] = {
    "doc": {
        "display_candidates": ["GT Sectra", "Canela", "Optima Nova LT Pro"],
        "data_candidates": ["GT Pressura Mono", "FF DIN"],
        "mood_note": "Scalpel-cut editorial serif matching Sahi logo anatomy",
    },
    "news": {
        "display_candidates": ["Druk Condensed", "PP Formula Condensed", "GT Sectra"],
        "data_candidates": ["GT Pressura Mono", "FF DIN"],
        "mood_note": "High-potency vertical condensed headline + archival mono",
    },
    "sports": {
        "display_candidates": ["Druk Condensed", "PP Formula Condensed", "Futura PT"],
        "data_candidates": ["FF DIN", "GT Pressura Mono"],
        "mood_note": "High-impact vertical poster headline + industrial DIN match telemetry",
    },
    "tech": {
        "display_candidates": ["Aeonik", "Futura PT", "Söhne"],
        "data_candidates": ["FF DIN", "GT Pressura Mono"],
        "mood_note": "Crisp contemporary neo-grotesk + precision DIN tabular metrics",
    },
    "finance": {
        "display_candidates": ["GT Sectra", "Söhne", "Aeonik"],
        "data_candidates": ["FF DIN", "GT Pressura Mono"],
        "mood_note": "Authoritative editorial serif + Economist-grade tabular numbers",
    },
    "science": {
        "display_candidates": ["Futura PT", "Optima Nova LT Pro", "Trajan Pro 3"],
        "data_candidates": ["GT Pressura Mono", "FF DIN"],
        "mood_note": "Geometric clarity & wide-tracked cinematic chapter titles",
    },
    "culture": {
        "label": "Culture / History",
        "display_candidates": ["Optima Nova LT Pro", "Trajan Pro 3", "GT Sectra"],
        "data_candidates": ["GT Pressura Mono", "FF DIN"],
        "mood_note": "Sculptural incised/monumental heritage typography",
    },
    "cinema": {
        "display_candidates": ["Futura PT", "Optima Nova LT Pro", "Aeonik"],
        "data_candidates": ["GT Pressura Mono", "FF DIN"],
        "mood_note": "Minimalist geometric cinema framing (wide tracking, zero forced serif)",
    },
    "scifi": {
        "display_candidates": ["Futura PT", "Aeonik", "PP Formula Condensed"],
        "data_candidates": ["GT Pressura Mono", "FF DIN"],
        "mood_note": "Brutalist geometric sci-fi (never random decorative serifs)",
    },
    "thriller": {
        "display_candidates": ["PP Formula Condensed", "FF DIN", "GT Sectra"],
        "data_candidates": ["GT Pressura Mono", "FF DIN"],
        "mood_note": "Tight high-tension condensed headlines + archival mono",
    },
    "general": {
        "display_candidates": ["GT Sectra", "Aeonik", "Optima Nova LT Pro"],
        "data_candidates": ["GT Pressura Mono", "FF DIN"],
        "mood_note": "Sahi masterbrand default core trio",
    },
}

MOOD_DISPLAY_OVERRIDES: dict[str, list[str]] = {
    "epic": ["Trajan Pro 3", "Optima Nova LT Pro", "GT Sectra"],
    "urgent": ["Druk Condensed", "PP Formula Condensed", "FF DIN"],
    "cinematic": ["Optima Nova LT Pro", "Futura PT", "GT Sectra"],
    "analytical": ["Aeonik", "Söhne", "GT Sectra"],
    "energetic": ["PP Formula Condensed", "Futura PT", "Aeonik"],
    "investigative": ["GT Sectra", "PP Formula Condensed", "GT Pressura Mono"],
    "calm": ["GT Sectra", "Optima Nova LT Pro", "Aeonik"],
}


AESTHETIC_OVERRIDES: dict[str, dict[str, str]] = {
    "geometric": {"display": "Futura PT", "serif": "Aeonik", "sans": "Aeonik"},
    "editorial": {"display": "GT Sectra", "serif": "GT Sectra", "sans": "Aeonik"},
    "monumental": {"display": "Trajan Pro 3", "serif": "Optima Nova LT Pro", "sans": "Aeonik"},
    "brutalist": {"display": "PP Formula Condensed", "serif": "GT Sectra", "sans": "Aeonik"},
    "archival": {"display": "GT Sectra", "serif": "GT Sectra", "sans": "Aeonik"},
}


def pick_first_verified(candidates: list[str], library: dict[str, dict[str, Any]], fallback: str) -> str:
    for name in candidates:
        entry = library.get(name)
        if entry and entry["turkish_verified"]:
            return name
    # Any verified family if preferred missing
    for name, entry in library.items():
        if entry["turkish_verified"]:
            return name
    return fallback


def build_type_script(
    *,
    domain: str = "general",
    mood: str = "analytical",
    aspect: str = "9:16",
    guest: str | None = None,
    aesthetic: str | None = None,
    brand: str = "sahi",
    fonts_dir: Path = DEFAULT_FONTS_DIR,
) -> dict[str, Any]:
    if domain not in DOMAIN_GUEST_PREFS:
        raise ValueError(f"Unknown domain: {domain}. Choose from {sorted(DOMAIN_GUEST_PREFS)}")
    if mood not in MOOD_DISPLAY_OVERRIDES:
        raise ValueError(f"Unknown mood: {mood}. Choose from {sorted(MOOD_DISPLAY_OVERRIDES)}")
    if aspect not in ("9:16", "16:9"):
        raise ValueError("aspect must be '9:16' or '16:9'")

    library = scan_foundry_library(fonts_dir)

    # Sahi 3 permanent core anchors (automatically promotes Söhne once full Turkish added)
    core_serif = pick_first_verified(["GT Sectra", "Optima Nova LT Pro"], library, "Georgia")
    core_sans = pick_first_verified(["Söhne", "Aeonik", "Futura PT"], library, "sans-serif")
    core_mono = pick_first_verified(["GT Pressura Mono"], library, "monospace")

    if aesthetic and aesthetic in AESTHETIC_OVERRIDES:
        ov = AESTHETIC_OVERRIDES[aesthetic]
        core_serif = pick_first_verified([ov["serif"], core_serif], library, core_serif)
        core_sans = pick_first_verified([ov["sans"], core_sans], library, core_sans)
        hero_display_override = pick_first_verified([ov["display"]], library, core_serif)
    else:
        hero_display_override = None

    # Guest display selection (explicit override or domain/mood smart routing)
    prof = DOMAIN_GUEST_PREFS[domain]
    if guest and guest.lower() not in ("auto", "none"):
        if guest not in library or not library[guest]["turkish_verified"]:
            verified_names = sorted(k for k, v in library.items() if v["turkish_verified"])
            raise ValueError(
                f"Guest font {guest!r} is missing or failed 12/12 Turkish cmap verification. "
                f"Verified local foundry fonts: {verified_names}"
            )
        hero_display = guest
    elif hero_display_override:
        hero_display = hero_display_override
    elif guest and guest.lower() == "none":
        hero_display = core_serif
    else:
        # Combine domain priority + mood boost
        if mood in ("epic", "urgent"):
            cand_list = MOOD_DISPLAY_OVERRIDES[mood] + prof["display_candidates"]
        else:
            cand_list = prof["display_candidates"] + MOOD_DISPLAY_OVERRIDES[mood]
        hero_display = pick_first_verified(cand_list, library, core_serif)

    data_font = pick_first_verified(prof["data_candidates"], library, core_mono)

    # Active families to emit in @font-face (max 4: 3 core + 1 guest/data)
    active_families: list[str] = []
    for fam in (hero_display, core_serif, core_sans, core_mono, data_font):
        if fam in library and library[fam]["turkish_verified"] and fam not in active_families:
            active_families.append(fam)
    active_families = active_families[:4]

    # Bringhurst modular scale tuned for 1080x1920 mobile vs 1920x1080 desktop/TV
    if aspect == "9:16":
        scale = {
            "meta": {"size_px": 20, "line_height": 1.35, "tracking_em": 0.14},
            "body": {"size_px": 28, "line_height": 1.44, "tracking_em": 0.0},
            "subhead": {"size_px": 48, "line_height": 1.18, "tracking_em": -0.01},
            "display": {"size_px": 88, "line_height": 1.10, "tracking_em": -0.02},
            "hero": {"size_px": 148, "line_height": 1.08, "tracking_em": -0.02},
            "max_chars_per_line": 24,
            "min_hold_sec": 1.2,
            "max_cps": 17.0,
        }
    else:
        scale = {
            "meta": {"size_px": 18, "line_height": 1.35, "tracking_em": 0.14},
            "body": {"size_px": 26, "line_height": 1.46, "tracking_em": 0.0},
            "subhead": {"size_px": 44, "line_height": 1.20, "tracking_em": -0.01},
            "display": {"size_px": 78, "line_height": 1.10, "tracking_em": -0.02},
            "hero": {"size_px": 124, "line_height": 1.08, "tracking_em": -0.02},
            "max_chars_per_line": 40,
            "min_hold_sec": 1.2,
            "max_cps": 17.0,
        }

    verified_all = sorted(k for k, v in library.items() if v["turkish_verified"])
    blocked_trial = sorted(k for k, v in library.items() if not v["turkish_verified"])

    return {
        "schema_version": "1.0",
        "brand": brand,
        "domain": domain,
        "mood": mood,
        "aspect": aspect,
        "fonts_dir": str(fonts_dir.resolve()),
        "roles": {
            "display": hero_display,
            "serif": core_serif,
            "sans": core_sans,
            "mono": core_mono,
            "data": data_font,
        },
        "active_families": active_families,
        "verified_families": verified_all,
        "blocked_non_turkish_families": blocked_trial,
        "scale": scale,
        "turkish_rules": {
            "html_lang": "tr",
            "opentype_locl": True,
            "min_display_line_height": 1.08,
            "mask_padding_block_em": 0.14,
            "tabular_nums_on_data": True,
        },
        "subtitle_font": {
            "family": core_sans,
            "note": "Use Sahi sans anchor for broadcast ASS/SRT readability.",
        },
        "faces": {fam: library[fam]["faces"] for fam in active_families},
    }


def render_typography_css(script: dict[str, Any], out_dir: Path) -> str:
    out_abs = out_dir.resolve()
    lines = [
        "/* Auto-generated by tools/type_system.py — Local Turkish-verified Foundry Fonts */",
        f"/* Brand: {script['brand']} | Domain: {script['domain']} | Mood: {script['mood']} | Aspect: {script['aspect']} */",
        "",
    ]
    for fam, faces in script["faces"].items():
        for face in faces:
            fp = Path(face["path"])
            try:
                rel = os.path.relpath(fp, out_abs).replace("\\", "/")
            except ValueError:
                rel = "file:///" + str(fp).replace("\\", "/")
            lines.extend([
                "@font-face {",
                f"  font-family: '{fam}';",
                f"  src: url('{rel}') format('{face['format']}');",
                f"  font-weight: {face['weight']};",
                f"  font-style: {face['style']};",
                "  font-display: block;",
                "}",
            ])
        lines.append("")

    r = script["roles"]
    sc = script["scale"]
    lines.extend([
        ":root {",
        f"  --font-display: '{r['display']}', '{r['serif']}', serif;",
        f"  --font-serif: '{r['serif']}', Georgia, serif;",
        f"  --font-sans: '{r['sans']}', -apple-system, sans-serif;",
        f"  --font-mono: '{r['mono']}', monospace;",
        f"  --font-data: '{r['data']}', '{r['mono']}', sans-serif;",
        f"  --type-meta: {sc['meta']['size_px']}px;",
        f"  --type-body: {sc['body']['size_px']}px;",
        f"  --type-subhead: {sc['subhead']['size_px']}px;",
        f"  --type-display: {sc['display']['size_px']}px;",
        f"  --type-hero: {sc['hero']['size_px']}px;",
        "}",
        "",
        "html[lang='tr'], body {",
        "  font-family: var(--font-sans);",
        "  font-feature-settings: 'locl' 1;",
        "  font-optical-sizing: auto;",
        "  -webkit-font-smoothing: antialiased;",
        "}",
        "",
        "/* Turkish diacritic-safe line reveal mask (prevents clipping İ, Ğ, Ö, Ü, Ş, Ç) */",
        ".sahi-mask-line {",
        "  overflow: hidden;",
        "  padding-block: 0.14em;",
        "  margin-block: -0.14em;",
        "}",
        "",
        ".sahi-tabular {",
        "  font-variant-numeric: tabular-nums;",
        "}",
        "",
    ])
    return "\n".join(lines)


def main(argv: list[str] | None = None) -> int:
    p = argparse.ArgumentParser(description="Generate local-foundry type_script.json and typography.css for Sahi/GenStudio.")
    p.add_argument("--domain", choices=sorted(DOMAIN_GUEST_PREFS), default="general")
    p.add_argument("--mood", choices=sorted(MOOD_DISPLAY_OVERRIDES), default="analytical")
    p.add_argument("--aspect", choices=["9:16", "16:9"], default="9:16")
    p.add_argument("--guest", default="auto", help="Optional explicit verified local font name, 'auto', or 'none'")
    p.add_argument("--aesthetic", choices=sorted(AESTHETIC_OVERRIDES), default=None, help="Match subject vibe (e.g. geometric for sci-fi/minimal cinema)")
    p.add_argument("--brand", default="sahi")
    p.add_argument("--fonts-dir", default=str(DEFAULT_FONTS_DIR))
    p.add_argument("--out-dir", default=".")
    p.add_argument("--list-fonts", action="store_true", help="Audit and list all local fonts with Turkish cmap status")
    args = p.parse_args(argv)

    fdir = Path(args.fonts_dir)
    if args.list_fonts:
        lib = scan_foundry_library(fdir)
        print(json.dumps(
            {k: {"turkish_verified": v["turkish_verified"], "face_count": v["face_count"], "skipped_non_turkish": v["skipped_non_turkish"]} for k, v in lib.items()},
            ensure_ascii=False,
            indent=2,
        ))
        return 0

    script = build_type_script(
        domain=args.domain,
        mood=args.mood,
        aspect=args.aspect,
        guest=args.guest,
        aesthetic=args.aesthetic,
        brand=args.brand,
        fonts_dir=fdir,
    )

    out_dir = Path(args.out_dir)
    out_dir.mkdir(parents=True, exist_ok=True)
    js_path = out_dir / "type_script.json"
    css_path = out_dir / "typography.css"

    js_path.write_text(json.dumps(script, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    css_path.write_text(render_typography_css(script, out_dir), encoding="utf-8")

    print(json.dumps({
        "status": "OK",
        "type_script": str(js_path),
        "typography_css": str(css_path),
        "domain": script["domain"],
        "mood": script["mood"],
        "roles": script["roles"],
        "active_families": script["active_families"],
        "verified_count": len(script["verified_families"]),
    }, ensure_ascii=False, indent=2))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
