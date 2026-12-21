#!/usr/bin/env python3
"""Sahi Masterbrand & GenStudio deterministic perceptual color engine.

Generates a unified `color_script.json` and `palette.css` for any video project:
- Exact Björn Ottosson Oklab / OKLCH (2021-01-25 D65) + constant-hue sRGB gamut clipping
- Exact Myndex APCA-W3 (0.0.98G-4g) polarity-aware luminance contrast + Leonardo contrast-first solver
- Google Material Color Utilities dislike-zone detector & fixer (dark olive/mud tones)
- H.264 / yuv420p 4:2:0 chroma cap (prevents red/blue subsampling bleed)
- Okabe-Ito CVD luminance separation guard (|dL| >= 0.18 in red-green confusion zones)
- 3-Layer Sahi Masterbrand architecture (Layer 1: fixed Sahi DNA, Layer 2: domain, Layer 3: episode)
- Act / scene beat progression (`hook`, `context`, `tension`, `data`, `quote`, `resolution`, `outro`)
- Direct outputs for `engine/subtitle-kit/make_ass.py` (`subtitle_colors`) and `tools/footage_fetch.py` (`footage_grade`)
"""
from __future__ import annotations

import argparse
import json
import math
import os
import sys
from pathlib import Path
from typing import Any


# ---------------------------------------------------------------------------
# 1. Exact Oklab / OKLCH math (Björn Ottosson, 2021-01-25 D65 matrices)
# ---------------------------------------------------------------------------

def clamp(x: float, lo: float, hi: float) -> float:
    return lo if x < lo else (hi if x > hi else x)


def hex_to_srgb(hex_color: str) -> tuple[float, float, float]:
    h = hex_color.strip().lstrip("#")
    if len(h) == 3:
        h = "".join(c * 2 for c in h)
    if len(h) != 6:
        raise ValueError(f"Invalid hex color: {hex_color!r}")
    r = int(h[0:2], 16) / 255.0
    g = int(h[2:4], 16) / 255.0
    b = int(h[4:6], 16) / 255.0
    return (r, g, b)


def srgb_to_hex(rgb: tuple[float, float, float]) -> str:
    r = int(round(clamp(rgb[0], 0.0, 1.0) * 255))
    g = int(round(clamp(rgb[1], 0.0, 1.0) * 255))
    b = int(round(clamp(rgb[2], 0.0, 1.0) * 255))
    return f"#{r:02X}{g:02X}{b:02X}"


def srgb_channel_to_linear(c: float) -> float:
    if c <= 0.04045:
        return c / 12.92
    return ((c + 0.055) / 1.055) ** 2.4


def linear_channel_to_srgb(c: float) -> float:
    if c <= 0.0031308:
        return 12.92 * c
    return 1.055 * (c ** (1.0 / 2.4)) - 0.055


def cbrt(x: float) -> float:
    return math.copysign(abs(x) ** (1.0 / 3.0), x)


def linear_srgb_to_oklab(r: float, g: float, b: float) -> tuple[float, float, float]:
    l_ = 0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b
    m_ = 0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b
    s_ = 0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b

    l_c = cbrt(l_)
    m_c = cbrt(m_)
    s_c = cbrt(s_)

    L = 0.2104542553 * l_c + 0.7936177850 * m_c - 0.0040720468 * s_c
    a = 1.9779984951 * l_c - 2.4285922050 * m_c + 0.4505937099 * s_c
    b_ = 0.0259040371 * l_c + 0.7827717662 * m_c - 0.8086757660 * s_c
    return (L, a, b_)


def oklab_to_linear_srgb(L: float, a: float, b_: float) -> tuple[float, float, float]:
    l_ = L + 0.3963377774 * a + 0.2158037573 * b_
    m_ = L - 0.1055613458 * a - 0.0638541728 * b_
    s_ = L - 0.0894841775 * a - 1.2914855480 * b_

    l = l_ * l_ * l_
    m = m_ * m_ * m_
    s = s_ * s_ * s_

    r = +4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s
    g = -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s
    b = -0.0041960863 * l - 0.7034186147 * m + 1.7076147010 * s
    return (r, g, b)


def hex_to_oklch(hex_color: str) -> tuple[float, float, float]:
    r, g, b = hex_to_srgb(hex_color)
    L, a, b_ = linear_srgb_to_oklab(
        srgb_channel_to_linear(r),
        srgb_channel_to_linear(g),
        srgb_channel_to_linear(b),
    )
    C = math.hypot(a, b_)
    h = math.degrees(math.atan2(b_, a)) % 360.0
    return (L, C, h)


def in_srgb_gamut(rgb: tuple[float, float, float], eps: float = 1e-6) -> bool:
    return (
        -eps <= rgb[0] <= 1.0 + eps
        and -eps <= rgb[1] <= 1.0 + eps
        and -eps <= rgb[2] <= 1.0 + eps
    )


def oklch_to_hex_clamped(L: float, C: float, h: float) -> str:
    """Constant-lightness, constant-hue sRGB gamut clipping via binary search on C."""
    L = clamp(L, 0.0, 1.0)
    C = max(0.0, C)
    rad = math.radians(h % 360.0)
    cos_h = math.cos(rad)
    sin_h = math.sin(rad)

    lin = oklab_to_linear_srgb(L, C * cos_h, C * sin_h)
    if in_srgb_gamut(lin):
        return srgb_to_hex(tuple(linear_channel_to_srgb(clamp(v, 0.0, 1.0)) for v in lin))  # type: ignore[arg-type]

    lo, hi = 0.0, C
    for _ in range(28):
        mid = (lo + hi) * 0.5
        cand = oklab_to_linear_srgb(L, mid * cos_h, mid * sin_h)
        if in_srgb_gamut(cand):
            lo = mid
        else:
            hi = mid

    lin = oklab_to_linear_srgb(L, lo * cos_h, lo * sin_h)
    return srgb_to_hex(tuple(linear_channel_to_srgb(clamp(v, 0.0, 1.0)) for v in lin))  # type: ignore[arg-type]


# ---------------------------------------------------------------------------
# 2. Exact APCA-W3 (Myndex SAPC-APCA 0.0.98G-4g) + Leonardo contrast solver
# ---------------------------------------------------------------------------

def apca_y(hex_color: str) -> float:
    r, g, b = hex_to_srgb(hex_color)
    y = 0.2126729 * (r ** 2.4) + 0.7151522 * (g ** 2.4) + 0.0721750 * (b ** 2.4)
    if y < 0.022:
        y += (0.022 - y) ** 1.414
    return y


def apca_contrast(text_hex: str, bg_hex: str) -> float:
    """Return signed APCA Lc (-108..+106). Negative means light text on dark bg."""
    y_txt = apca_y(text_hex)
    y_bg = apca_y(bg_hex)
    if abs(y_bg - y_txt) < 0.0005:
        return 0.0

    if y_bg > y_txt:
        # Dark text on light background (positive Lc)
        sapc = ((y_bg ** 0.56) - (y_txt ** 0.57)) * 1.14
        if sapc < 0.1:
            return 0.0
        return (sapc - 0.027) * 100.0
    else:
        # Light text on dark background (negative Lc)
        sapc = ((y_bg ** 0.65) - (y_txt ** 0.62)) * 1.14
        if sapc > -0.1:
            return 0.0
        return (sapc + 0.027) * 100.0


def solve_for_apca(
    bg_hex: str,
    hue: float,
    chroma: float,
    target_lc: float,
    *,
    prefer_light: bool | None = None,
    max_lc: float | None = None,
) -> str:
    """Leonardo-style contrast-first solver: find OKLCH L hitting target |Lc| on bg_hex."""
    bg_L, _, _ = hex_to_oklch(bg_hex)
    if prefer_light is None:
        prefer_light = bg_L < 0.5

    if prefer_light:
        lo, hi = max(bg_L + 0.02, 0.20), 0.98
        best_hex = oklch_to_hex_clamped(hi, chroma, hue)
        best_err = abs(abs(apca_contrast(best_hex, bg_hex)) - target_lc)
        for _ in range(32):
            mid = (lo + hi) * 0.5
            hx = oklch_to_hex_clamped(mid, chroma, hue)
            lc = abs(apca_contrast(hx, bg_hex))
            err = abs(lc - target_lc)
            if err < best_err:
                best_err = err
                best_hex = hx
            if lc < target_lc:
                lo = mid
            else:
                hi = mid
        if max_lc is not None and abs(apca_contrast(best_hex, bg_hex)) > max_lc:
            # Pull down slightly so we never exceed OLED halation ceiling
            return solve_for_apca(bg_hex, hue, chroma, max_lc - 1.0, prefer_light=True)
        return best_hex
    else:
        lo, hi = 0.08, min(bg_L - 0.02, 0.85)
        best_hex = oklch_to_hex_clamped(lo, chroma, hue)
        best_err = abs(abs(apca_contrast(best_hex, bg_hex)) - target_lc)
        for _ in range(32):
            mid = (lo + hi) * 0.5
            hx = oklch_to_hex_clamped(mid, chroma, hue)
            lc = abs(apca_contrast(hx, bg_hex))
            err = abs(lc - target_lc)
            if err < best_err:
                best_err = err
                best_hex = hx
            if lc < target_lc:
                hi = mid
            else:
                lo = mid
        if max_lc is not None and abs(apca_contrast(best_hex, bg_hex)) > max_lc:
            return solve_for_apca(bg_hex, hue, chroma, max_lc - 1.0, prefer_light=False)
        return best_hex


# ---------------------------------------------------------------------------
# 3. Physical Video & Perceptual Guards (M3 Dislike, 4:2:0, Okabe-Ito CVD)
# ---------------------------------------------------------------------------

def is_dislike_mud(L: float, C: float, h: float) -> bool:
    """Material Color Utilities dislike zone: dark yellow-green / olive-brown mud."""
    h_mod = h % 360.0
    return (85.0 <= h_mod <= 122.0) and (L < 0.68) and (C >= 0.04)


def fix_dislike_mud(L: float, C: float, h: float) -> tuple[float, float, float, bool]:
    if is_dislike_mud(L, C, h):
        return (max(L, 0.72), min(C, 0.16), h, True)
    return (L, C, h, False)


def cap_chroma_420(C: float, h: float, *, is_text: bool = False) -> float:
    """Cap OKLCH chroma to prevent H.264 yuv420p 4:2:0 subsampling bleeding."""
    h_mod = h % 360.0
    # Red (15..45) and pure Blue (250..285) suffer worst 4:2:0 chroma smear
    in_red_blue_danger = (15.0 <= h_mod <= 45.0) or (250.0 <= h_mod <= 285.0)
    if is_text:
        limit = 0.18 if in_red_blue_danger else 0.21
    else:
        limit = 0.20 if in_red_blue_danger else 0.22
    return min(C, limit)


def hue_diff(h1: float, h2: float) -> float:
    d = abs((h1 % 360.0) - (h2 % 360.0))
    return min(d, 360.0 - d)


def is_red_green_cvd_risk(h1: float, h2: float) -> bool:
    """Check if two hues fall into classic deuteranopia/protanopia confusion regions."""
    def bucket(h: float) -> str:
        hm = h % 360.0
        if (0 <= hm <= 55) or (330 <= hm < 360):
            return "red_orange"
        if 115 <= hm <= 175:
            return "green"
        return "other"

    b1, b2 = bucket(h1), bucket(h2)
    return {b1, b2} == {"red_orange", "green"}


def enforce_cvd_separation(
    primary_hex: str,
    secondary_hex: str,
    bg_hex: str,
    *,
    min_dl: float = 0.18,
) -> tuple[str, bool]:
    """Ensure |dL| >= min_dl between primary and secondary when CVD confusion is possible."""
    L1, _, h1 = hex_to_oklch(primary_hex)
    L2, C2, h2 = hex_to_oklch(secondary_hex)
    if not is_red_green_cvd_risk(h1, h2) and hue_diff(h1, h2) >= 25.0:
        if abs(L1 - L2) >= 0.08:
            return (secondary_hex, False)
    if abs(L1 - L2) >= min_dl:
        return (secondary_hex, False)

    bg_L, _, _ = hex_to_oklch(bg_hex)
    # Push secondary L away from primary L while preserving contrast against bg
    cand_up = clamp(L1 + min_dl + 0.02, 0.25, 0.90)
    cand_dn = clamp(L1 - min_dl - 0.02, 0.25, 0.90)
    hx_up = oklch_to_hex_clamped(cand_up, C2, h2)
    hx_dn = oklch_to_hex_clamped(cand_dn, C2, h2)
    lc_up = abs(apca_contrast(hx_up, bg_hex))
    lc_dn = abs(apca_contrast(hx_dn, bg_hex))

    # Prefer whichever side stays readable on bg_hex
    chosen = hx_up if lc_up >= lc_dn else hx_dn
    if bg_L < 0.5 and abs(apca_contrast(chosen, bg_hex)) < 45.0:
        chosen = hx_up
    return (chosen, True)


# ---------------------------------------------------------------------------
# 4. Dominant Color Extraction from Subject Image (Optional Pillow)
# ---------------------------------------------------------------------------

def extract_dominant_hex_from_image(image_path: str) -> dict[str, Any]:
    try:
        from PIL import Image  # type: ignore[import-not-found]
    except ImportError as exc:
        raise RuntimeError(
            "Pillow is required for --extract-from. Install pillow or pass --subject-hex."
        ) from exc

    p = Path(image_path)
    if not p.exists():
        raise FileNotFoundError(f"Image not found: {image_path}")

    img = Image.open(p).convert("RGB").resize((64, 64))
    pixels = list(img.getdata())

    # Bucket pixels by 15-degree OKLCH hue sectors, scoring by perceptual chroma & population
    bins: dict[int, list[tuple[float, float, float]]] = {}
    for r8, g8, b8 in pixels:
        hx = f"#{r8:02X}{g8:02X}{b8:02X}"
        L, C, h = hex_to_oklch(hx)
        if C < 0.05 or L < 0.14 or L > 0.92:
            continue
        b_idx = int((h % 360.0) // 15.0)
        bins.setdefault(b_idx, []).append((L, C, h))

    if not bins:
        return {"hex": "#D49B4B", "source": str(p), "fallback": True, "reason": "achromatic_image"}

    best_score = -1.0
    best_tuple = (0.68, 0.14, 65.0)
    for vals in bins.values():
        pop = len(vals) / max(1, len(pixels))
        avg_L = sum(v[0] for v in vals) / len(vals)
        avg_C = sum(v[1] for v in vals) / len(vals)
        # Circular mean for hue
        sin_sum = sum(math.sin(math.radians(v[2])) for v in vals)
        cos_sum = sum(math.cos(math.radians(v[2])) for v in vals)
        avg_h = math.degrees(math.atan2(sin_sum, cos_sum)) % 360.0
        mud_penalty = 0.35 if is_dislike_mud(avg_L, avg_C, avg_h) else 1.0
        score = (pop * 0.65 + avg_C * 1.8) * mud_penalty
        if score > best_score:
            best_score = score
            best_tuple = (avg_L, avg_C, avg_h)

    L, C, h = best_tuple
    L, C, h, _ = fix_dislike_mud(L, C, h)
    C = cap_chroma_420(C, h)
    return {
        "hex": oklch_to_hex_clamped(L, C, h),
        "oklch": [round(L, 4), round(C, 4), round(h, 2)],
        "source": str(p),
        "fallback": False,
    }


# ---------------------------------------------------------------------------
# 5. Sahi Masterbrand 3-Layer Profiles & Domain / Mood / Harmony Matrices
# ---------------------------------------------------------------------------

SAHI_LAYER1_DARK = {
    "bg_canvas": "#141311",   # Matte Basalt (official Sahi BRAND.md)
    "surface_1": "#1D1B18",   # Elevated dark editorial card
    "surface_2": "#272420",   # Interactive / callout surface
    "border": "#3A352E",      # Quiet stone hairline
    "text_high": "#F2EDE4",   # Warm Stone / Limestone (official Sahi BRAND.md, Lc ~94, capped for headlines)
    "text_headline": "#E6E0D5",  # Slightly pulled-back Warm Stone (Lc ~86 on #141311 -> zero OLED halation)
    "text_mid": "#C2BBB0",    # Secondary copy (Lc ~66)
    "text_low": "#8E877C",    # Metadata / caption (Lc ~40)
    "outline_dark": "#141311",
}

SAHI_LAYER1_LIGHT = {
    "bg_canvas": "#F2EDE4",   # Warm Stone (official Sahi BRAND.md)
    "surface_1": "#E8E1D4",   # Paper card
    "surface_2": "#DDD4C4",   # Highlight panel
    "border": "#C3B8A5",      # Stone divider
    "text_high": "#141311",   # Matte Basalt
    "text_headline": "#2E2B26",  # Pulled slightly back from pure black (Lc ~88 on #F2EDE4 -> crisp without glare)
    "text_mid": "#46413A",
    "text_low": "#6E675D",
    "outline_dark": "#141311",
}

# Domain Layer 2 profiles: default (primary_hue, primary_chroma, default_harmony, footage_preset, temp_shift)
DOMAIN_PROFILES: dict[str, dict[str, Any]] = {
    "tech": {
        "label": "Sahi Teknoloji",
        "primary_hue": 232.0,     # Crisp editorial cobalt/steel cyan
        "primary_chroma": 0.145,
        "secondary_hue": 68.0,    # Warm amber data accent
        "harmony": "split-complementary",
        "footage_preset": "editorial",
        "grade_temp": "cool_neutral",
    },
    "news": {
        "label": "Sahi Gündem",
        "primary_hue": 28.0,      # Editorial terracotta/vermilion (4:2:0 safe, never neon #FF0000)
        "primary_chroma": 0.165,
        "secondary_hue": 238.0,   # Cool slate blue for verification/context
        "harmony": "complementary",
        "footage_preset": "editorial",
        "grade_temp": "neutral_crisp",
    },
    "doc": {
        "label": "Sahi Belgesel",
        "primary_hue": 72.0,      # Warm ochre / archival gold
        "primary_chroma": 0.130,
        "secondary_hue": 205.0,   # Deep slate teal
        "harmony": "split-complementary",
        "footage_preset": "mystic",
        "grade_temp": "warm_archival",
    },
    "finance": {
        "label": "Sahi Ekonomi",
        "primary_hue": 158.0,     # Deep editorial emerald
        "primary_chroma": 0.135,
        "secondary_hue": 58.0,    # Muted bullion gold
        "harmony": "analogous",
        "footage_preset": "editorial",
        "grade_temp": "cool_slate",
    },
    "sports": {
        "label": "Sahi Spor / Futbol",
        "primary_hue": 148.0,     # Pitch emerald (overridden when club --subject-hex or --extract-from given)
        "primary_chroma": 0.155,
        "secondary_hue": 76.0,    # Stadium amber / spotlight gold
        "harmony": "split-complementary",
        "footage_preset": "editorial",
        "grade_temp": "punchy_filmic",
    },
    "science": {
        "label": "Sahi Bilim",
        "primary_hue": 195.0,     # Editorial teal-cyan
        "primary_chroma": 0.140,
        "secondary_hue": 74.0,    # Solar ochre
        "harmony": "split-complementary",
        "footage_preset": "editorial",
        "grade_temp": "cool_clean",
    },
    "culture": {
        "label": "Sahi Kültür & Tarih",
        "primary_hue": 42.0,      # Anatolian terracotta / burnt sienna
        "primary_chroma": 0.140,
        "secondary_hue": 248.0,   # Lapis slate
        "harmony": "complementary",
        "footage_preset": "mystic",
        "grade_temp": "warm_stone",
    },
    "general": {
        "label": "Sahi Ana Marka",
        "primary_hue": 68.0,      # Warm editorial amber
        "primary_chroma": 0.140,
        "secondary_hue": 225.0,   # Slate steel
        "harmony": "split-complementary",
        "footage_preset": "editorial",
        "grade_temp": "neutral_filmic",
    },
}

# Mood modifiers (grounded in Valdez & Mehrabian 1994 PAD: arousal via chroma, dominance via lightness)
MOOD_MODIFIERS: dict[str, dict[str, float]] = {
    "analytical": {"chroma_mult": 0.90, "target_lc": 68.0, "grade_sat": 0.84},
    "urgent": {"chroma_mult": 1.12, "target_lc": 72.0, "grade_sat": 0.88},
    "cinematic": {"chroma_mult": 0.85, "target_lc": 64.0, "grade_sat": 0.80},
    "energetic": {"chroma_mult": 1.10, "target_lc": 74.0, "grade_sat": 0.90},
    "investigative": {"chroma_mult": 0.88, "target_lc": 66.0, "grade_sat": 0.82},
    "calm": {"chroma_mult": 0.78, "target_lc": 62.0, "grade_sat": 0.82},
}

HARMONY_OFFSETS: dict[str, float] = {
    "monochromatic": 0.0,
    "analogous": 34.0,
    "split-complementary": 150.0,
    "complementary": 180.0,
    "triadic": 120.0,
}


def compute_secondary_hue(primary_hue: float, harmony: str, domain_default_sec: float | None = None) -> float:
    if harmony == "domain-default" and domain_default_sec is not None:
        return domain_default_sec
    offset = HARMONY_OFFSETS.get(harmony, 150.0)
    if offset == 0.0:
        return primary_hue % 360.0
    return (primary_hue + offset) % 360.0


def build_palette(
    *,
    domain: str = "general",
    mood: str = "analytical",
    theme: str = "dark",
    harmony: str | None = None,
    subject_hex: str | None = None,
    extract_from: str | None = None,
    avoid_pair: str | None = None,
    brand: str = "sahi",
) -> dict[str, Any]:
    if domain not in DOMAIN_PROFILES:
        raise ValueError(f"Unknown domain: {domain}. Choose from {sorted(DOMAIN_PROFILES)}")
    if mood not in MOOD_MODIFIERS:
        raise ValueError(f"Unknown mood: {mood}. Choose from {sorted(MOOD_MODIFIERS)}")
    if theme not in ("dark", "light"):
        raise ValueError("theme must be 'dark' or 'light'")

    prof = DOMAIN_PROFILES[domain]
    mod = MOOD_MODIFIERS[mood]
    base = dict(SAHI_LAYER1_DARK if theme == "dark" else SAHI_LAYER1_LIGHT)
    is_dark = theme == "dark"

    chosen_harmony = harmony or prof["harmony"]
    extraction_meta: dict[str, Any] | None = None

    if extract_from:
        extraction_meta = extract_dominant_hex_from_image(extract_from)
        subject_hex = extraction_meta["hex"]

    if subject_hex:
        sL, sC, sH = hex_to_oklch(subject_hex)
        prim_hue = sH
        prim_chroma = max(0.11, min(sC, 0.19)) * mod["chroma_mult"]
        used_custom_subject = True
    else:
        prim_hue = prof["primary_hue"]
        prim_chroma = prof["primary_chroma"] * mod["chroma_mult"]
        used_custom_subject = False

    prim_chroma = cap_chroma_420(prim_chroma, prim_hue, is_text=False)

    # Solve primary accent against bg_canvas with Leonardo APCA contrast-first solver
    bg_hex = base["bg_canvas"]
    accent_primary = solve_for_apca(
        bg_hex,
        prim_hue,
        prim_chroma,
        target_lc=mod["target_lc"],
        prefer_light=is_dark,
        max_lc=86.0,
    )
    pL, pC, pH = hex_to_oklch(accent_primary)
    pL, pC, pH, mud_fixed_p = fix_dislike_mud(pL, pC, pH)
    pC = cap_chroma_420(pC, pH, is_text=False)
    accent_primary = oklch_to_hex_clamped(pL, pC, pH)

    # Secondary accent
    if not used_custom_subject and harmony is None:
        sec_hue = prof["secondary_hue"]
    else:
        sec_hue = compute_secondary_hue(pH, chosen_harmony, prof["secondary_hue"])

    sec_chroma = cap_chroma_420(max(0.08, pC * 0.78), sec_hue, is_text=False)
    # Give secondary a slightly different contrast target so hierarchy stays unmistakable
    sec_target_lc = max(52.0, mod["target_lc"] - 10.0)
    accent_secondary = solve_for_apca(
        bg_hex,
        sec_hue,
        sec_chroma,
        target_lc=sec_target_lc,
        prefer_light=is_dark,
        max_lc=82.0,
    )
    s2L, s2C, s2H = hex_to_oklch(accent_secondary)
    s2L, s2C, s2H, mud_fixed_s = fix_dislike_mud(s2L, s2C, s2H)
    s2C = cap_chroma_420(s2C, s2H, is_text=False)
    accent_secondary = oklch_to_hex_clamped(s2L, s2C, s2H)

    # Enforce CVD lightness separation
    accent_secondary, cvd_adjusted = enforce_cvd_separation(accent_primary, accent_secondary, bg_hex)

    # Soft tinted surface & muted accent for subtle editorial cards/context beats
    bg_L, _, _ = hex_to_oklch(bg_hex)
    accent_soft_bg = oklch_to_hex_clamped(
        bg_L + (0.06 if is_dark else -0.05),
        min(0.032, pC * 0.25),
        pH,
    )
    accent_muted = oklch_to_hex_clamped(
        pL - (0.14 if is_dark else -0.10),
        max(0.05, pC * 0.55),
        pH,
    )

    # Tension / alert accent (controlled terracotta-amber, 4:2:0 safe, never neon red)
    tension_hue = 26.0 if hue_diff(pH, 26.0) > 25.0 else 58.0
    tension_chroma = cap_chroma_420(0.155, tension_hue, is_text=False)
    accent_tension = solve_for_apca(
        bg_hex,
        tension_hue,
        tension_chroma,
        target_lc=66.0,
        prefer_light=is_dark,
        max_lc=82.0,
    )

    # Subtitle highlight color (4:2:0 text-safe & high APCA >= 72 on #141311 dark outline/scrim)
    sub_highlight = solve_for_apca(
        "#141311",
        pH if not (220.0 <= pH <= 285.0) else 72.0,  # Pure blue subtitles blur on mobile; fall back to warm amber
        cap_chroma_420(min(pC, 0.16), pH, is_text=True),
        target_lc=78.0,
        prefer_light=True,
        max_lc=88.0,
    )

    # Semantic tokens
    tokens = {
        "bg-canvas": base["bg_canvas"],
        "surface-1": base["surface_1"],
        "surface-2": base["surface_2"],
        "surface-tinted": accent_soft_bg,
        "border": base["border"],
        "text-high": base["text_high"],
        "text-headline": base["text_headline"],
        "text-mid": base["text_mid"],
        "text-low": base["text_low"],
        "accent-primary": accent_primary,
        "accent-secondary": accent_secondary,
        "accent-muted": accent_muted,
        "accent-tension": accent_tension,
    }

    # Act / Scene Beat Progression (Color Script)
    beats = {
        "hook": {
            "role": "Açılış / dikkat çekme — yüksek okunabilirlik, ana vurgu aktif",
            "bg": base["bg_canvas"],
            "surface": base["surface_1"],
            "headline": base["text_headline"],
            "accent": accent_primary,
            "accent_alt": accent_secondary,
            "accent_budget_pct": "10-15%",
        },
        "context": {
            "role": "Bağlam / arka plan — sakin nötr yüzey, yumuşatılmış vurgu",
            "bg": base["bg_canvas"],
            "surface": accent_soft_bg,
            "headline": base["text_headline"],
            "accent": accent_muted,
            "accent_alt": base["text_mid"],
            "accent_budget_pct": "5-8%",
        },
        "tension": {
            "role": "Çatışma / kırılma anı — gerilim vurgusu devrede",
            "bg": "#11100E" if is_dark else "#EBE4D8",
            "surface": base["surface_1"],
            "headline": base["text_high"],
            "accent": accent_tension,
            "accent_alt": accent_primary,
            "accent_budget_pct": "8-12%",
        },
        "data": {
            "role": "Veri / karşılaştırma — CVD güvenli iki seri (birincil + ikincil)",
            "bg": base["bg_canvas"],
            "surface": base["surface_1"],
            "headline": base["text_headline"],
            "accent": accent_primary,
            "accent_alt": accent_secondary,
            "accent_budget_pct": "10-15%",
        },
        "quote": {
            "role": "Alıntı / tanıklık — editoryal kart hissi, sakin odak",
            "bg": base["surface_1"],
            "surface": base["surface_2"],
            "headline": base["text_headline"],
            "accent": accent_muted,
            "accent_alt": accent_primary,
            "accent_budget_pct": "5-8%",
        },
        "resolution": {
            "role": "Sonuç / toparlama — dengeli ana vurgu ve temiz nefes alanı",
            "bg": base["bg_canvas"],
            "surface": base["surface_1"],
            "headline": base["text_headline"],
            "accent": accent_primary,
            "accent_alt": base["text_mid"],
            "accent_budget_pct": "6-10%",
        },
        "outro": {
            "role": "Sahi kapanış / logo imzası — saf Sahi DNA'sına dönüş",
            "bg": SAHI_LAYER1_DARK["bg_canvas"],
            "surface": SAHI_LAYER1_DARK["surface_1"],
            "headline": SAHI_LAYER1_DARK["text_high"],
            "accent": accent_primary,
            "accent_alt": SAHI_LAYER1_DARK["text_mid"],
            "accent_budget_pct": "3-6%",
        },
    }

    # Audit metrics
    lc_headline = round(abs(apca_contrast(tokens["text-headline"], tokens["bg-canvas"])), 2)
    lc_body = round(abs(apca_contrast(tokens["text-high"], tokens["bg-canvas"])), 2)
    lc_mid = round(abs(apca_contrast(tokens["text-mid"], tokens["bg-canvas"])), 2)
    lc_accent_p = round(abs(apca_contrast(tokens["accent-primary"], tokens["bg-canvas"])), 2)
    lc_accent_s = round(abs(apca_contrast(tokens["accent-secondary"], tokens["bg-canvas"])), 2)
    lc_sub_hi = round(abs(apca_contrast(sub_highlight, "#141311")), 2)

    pL_f, pC_f, pH_f = hex_to_oklch(accent_primary)
    sL_f, sC_f, sH_f = hex_to_oklch(accent_secondary)

    token_details = {}
    for k, hx in tokens.items():
        L, C, h = hex_to_oklch(hx)
        token_details[k] = {
            "hex": hx,
            "oklch": [round(L, 4), round(C, 4), round(h, 2)],
            "apca_on_canvas": round(abs(apca_contrast(hx, tokens["bg-canvas"])), 2),
        }

    # Allowed hex whitelist (for color_check.py)
    allowed_hexes = sorted({
        v.upper()
        for v in list(tokens.values())
        + [sub_highlight, "#F6F3EC", "#141311", "#11100E", "#EBE4D8", "#F2EDE4"]
    })

    result = {
        "schema_version": "1.0",
        "brand": brand,
        "domain": domain,
        "domain_label": prof["label"],
        "mood": mood,
        "theme": theme,
        "harmony": chosen_harmony,
        "subject_hex": subject_hex.upper() if subject_hex else None,
        "extraction": extraction_meta,
        "avoid_pair": avoid_pair,
        "tokens": tokens,
        "token_details": token_details,
        "beats": beats,
        "subtitle_colors": {
            "primary_hex": "#F2EDE4",
            "highlight_hex": sub_highlight,
            "outline_hex": "#141311",
            "apca_highlight_on_outline": lc_sub_hi,
        },
        "footage_grade": {
            "preset": prof["footage_preset"],
            "temperature": prof["grade_temp"],
            "target_saturation": mod["grade_sat"],
            "note": "Use with tools/footage_fetch.py --grade <preset> so B-roll matches Sahi filmic matte obsidian + warm stone.",
        },
        "allowed_hexes": allowed_hexes,
        "audit": {
            "apca_headline": lc_headline,
            "apca_body": lc_body,
            "apca_mid": lc_mid,
            "apca_accent_primary": lc_accent_p,
            "apca_accent_secondary": lc_accent_s,
            "primary_chroma_oklch": round(pC_f, 4),
            "secondary_chroma_oklch": round(sC_f, 4),
            "accent_dl_separation": round(abs(pL_f - sL_f), 4),
            "mud_fixed_primary": mud_fixed_p,
            "mud_fixed_secondary": mud_fixed_s,
            "cvd_adjusted": cvd_adjusted,
            "all_gates_pass": (
                lc_headline >= 60.0
                and lc_headline <= 92.0
                and lc_body >= 75.0
                and lc_accent_p >= 45.0
                and pC_f <= 0.225
                and sC_f <= 0.225
            ),
        },
    }
    return result


def render_css(script: dict[str, Any]) -> str:
    t = script["tokens"]
    lines = [
        "/* Auto-generated by tools/color_palette.py — DO NOT hand-invent hex values */",
        f"/* Brand: {script['brand']} | Domain: {script['domain']} | Mood: {script['mood']} | Theme: {script['theme']} */",
        ":root {",
    ]
    for name, hx in t.items():
        lines.append(f"  --{name}: {hx};")
    lines.extend([
        "  --beat-bg: var(--bg-canvas);",
        "  --beat-surface: var(--surface-1);",
        "  --beat-headline: var(--text-headline);",
        "  --beat-accent: var(--accent-primary);",
        "  --beat-accent-alt: var(--accent-secondary);",
        "}",
        "",
    ])

    for beat_name, b in script["beats"].items():
        lines.extend([
            f'/* {beat_name}: {b["role"]} */',
            f'[data-beat="{beat_name}"] {{',
            f'  --beat-bg: {b["bg"]};',
            f'  --beat-surface: {b["surface"]};',
            f'  --beat-headline: {b["headline"]};',
            f'  --beat-accent: {b["accent"]};',
            f'  --beat-accent-alt: {b["accent_alt"]};',
            "}",
            "",
        ])
    return "\n".join(lines)


def main(argv: list[str] | None = None) -> int:
    p = argparse.ArgumentParser(description="Generate perceptual Sahi/GenStudio color_script.json and palette.css.")
    p.add_argument("--domain", choices=sorted(DOMAIN_PROFILES), default="general")
    p.add_argument("--mood", choices=sorted(MOOD_MODIFIERS), default="analytical")
    p.add_argument("--theme", choices=["dark", "light"], default="dark")
    p.add_argument("--harmony", choices=sorted(HARMONY_OFFSETS), default=None)
    p.add_argument("--brand", default="sahi")
    p.add_argument("--subject-hex", default=None, help="Optional subject hex color (e.g. #1A5276)")
    p.add_argument("--extract-from", default=None, help="Optional key image path to extract dominant subject color")
    p.add_argument("--avoid-pair", default=None, help="Optional pair/association note to avoid")
    p.add_argument("--out-dir", default=".", help="Output directory for color_script.json and palette.css")
    p.add_argument("--json-only", action="store_true", help="Print JSON to stdout without writing files")
    args = p.parse_args(argv)

    script = build_palette(
        domain=args.domain,
        mood=args.mood,
        theme=args.theme,
        harmony=args.harmony,
        subject_hex=args.subject_hex,
        extract_from=args.extract_from,
        avoid_pair=args.avoid_pair,
        brand=args.brand,
    )

    if args.json_only:
        print(json.dumps(script, ensure_ascii=False, indent=2))
        return 0

    out_dir = Path(args.out_dir)
    out_dir.mkdir(parents=True, exist_ok=True)
    json_path = out_dir / "color_script.json"
    css_path = out_dir / "palette.css"

    json_path.write_text(json.dumps(script, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    css_path.write_text(render_css(script), encoding="utf-8")

    print(
        json.dumps(
            {
                "status": "OK" if script["audit"]["all_gates_pass"] else "WARN",
                "color_script": str(json_path),
                "palette_css": str(css_path),
                "domain": script["domain"],
                "mood": script["mood"],
                "accent_primary": script["tokens"]["accent-primary"],
                "accent_secondary": script["tokens"]["accent-secondary"],
                "subtitle_highlight": script["subtitle_colors"]["highlight_hex"],
                "audit": script["audit"],
            },
            ensure_ascii=False,
            indent=2,
        )
    )
    return 0 if script["audit"]["all_gates_pass"] else 1


if __name__ == "__main__":
    raise SystemExit(main())
