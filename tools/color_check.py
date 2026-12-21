#!/usr/bin/env python3
"""Physical & perceptual color gate for GenStudio / Sahi video scenes.

Invoked automatically by `.agents/skills/genstudio-color/checks.json` via `control/checks.cjs`
whenever a scene HTML file is written.

Enforces 6 objective physical gates:
1. Palette presence & discipline: `color_script.json` must exist; no rogue unapproved hex literals.
2. Scene beat role: HTML must declare `data-beat="hook|context|tension|data|quote|resolution|outro"`.
3. H.264 4:2:0 chroma ceiling: no literal hex with OKLCH C > 0.225 (prevents red/blue subsampling bleed).
4. Material 3 dislike mud guard: no dark yellow-green/olive mud literals.
5. APCA contrast & OLED halation guard: rejects raw #FFFFFF on #000000 and checks CSS fg/bg pairs.
6. Accent hue budget: max 3 distinct chromatic hue clusters per scene (prevents rainbow clutter).
"""
from __future__ import annotations

import argparse
import json
import re
import sys
from pathlib import Path
from typing import Any

sys.path.insert(0, str(Path(__file__).resolve().parent))
import color_palette as cp


VALID_BEATS = {"hook", "context", "tension", "data", "quote", "resolution", "outro"}
HEX_RE = re.compile(r"#(?:[0-9a-fA-F]{6}|[0-9a-fA-F]{3})\b")
STYLE_BLOCK_RE = re.compile(r"<style\b[^>]*>(.*?)</style>", re.IGNORECASE | re.DOTALL)
CSS_COMMENT_RE = re.compile(r"/\*.*?\*/", re.DOTALL)
HTML_COMMENT_RE = re.compile(r"<!--.*?-->", re.DOTALL)
DATA_BEAT_RE = re.compile(r'\bdata-beat\s*=\s*["\']([a-zA-Z0-9_-]+)["\']', re.IGNORECASE)
CSS_RULE_RE = re.compile(r"([^{}]+)\{([^{}]+)\}")


def normalize_hex(hx: str) -> str:
    h = hx.strip().lstrip("#").upper()
    if len(h) == 3:
        h = "".join(c * 2 for c in h)
    return f"#{h}"


def find_color_script(scene_path: Path, explicit: str | None = None) -> Path | None:
    if explicit:
        p = Path(explicit)
        return p if p.exists() else None
    cur = scene_path.resolve().parent
    for _ in range(4):
        cand = cur / "color_script.json"
        if cand.exists():
            return cand
        if cur.parent == cur:
            break
        cur = cur.parent
    return None


def strip_non_color_noise(text: str) -> str:
    # Remove HTML comments, CSS comments, and embedded data URIs (e.g. inline SVG icons)
    t = HTML_COMMENT_RE.sub("", text)
    t = CSS_COMMENT_RE.sub("", t)
    t = re.sub(r"data:image/[^\"')]+", "", t, flags=re.IGNORECASE)
    return t


def resolve_css_color(val: str, var_map: dict[str, str]) -> str | None:
    v = val.strip().rstrip("!important").strip()
    m_var = re.search(r"var\(\s*(--[a-zA-Z0-9_-]+)\s*(?:,\s*([^)]+))?\)", v)
    if m_var:
        key = m_var.group(1)
        if key in var_map:
            return var_map[key]
        if m_var.group(2):
            return resolve_css_color(m_var.group(2), var_map)
        return None
    m_hex = HEX_RE.search(v)
    if m_hex:
        return normalize_hex(m_hex.group(0))
    return None


def extract_var_map(text: str, script: dict[str, Any] | None) -> dict[str, str]:
    vmap: dict[str, str] = {}
    if script:
        for k, hx in (script.get("tokens") or {}).items():
            vmap[f"--{k}"] = normalize_hex(hx)
        # Default beat vars
        tokens = script.get("tokens") or {}
        if "bg-canvas" in tokens:
            vmap["--beat-bg"] = normalize_hex(tokens["bg-canvas"])
        if "surface-1" in tokens:
            vmap["--beat-surface"] = normalize_hex(tokens["surface-1"])
        if "text-headline" in tokens:
            vmap["--beat-headline"] = normalize_hex(tokens["text-headline"])
        if "accent-primary" in tokens:
            vmap["--beat-accent"] = normalize_hex(tokens["accent-primary"])
        if "accent-secondary" in tokens:
            vmap["--beat-accent-alt"] = normalize_hex(tokens["accent-secondary"])
    # Also pick up inline --var: #HEX definitions in the HTML
    for m in re.finditer(r"(--[a-zA-Z0-9_-]+)\s*:\s*(#[0-9a-fA-F]{3,6})\b", text):
        vmap[m.group(1)] = normalize_hex(m.group(2))
    return vmap


def check_scene(scene_path: Path, palette_path: str | None = None) -> dict[str, Any]:
    errors: list[str] = []
    warnings: list[str] = []

    raw = scene_path.read_text(encoding="utf-8", errors="replace")
    cleaned = strip_non_color_noise(raw)
    is_html = scene_path.suffix.lower() in (".html", ".htm")

    # Gate 1: Locate color_script.json
    script_file = find_color_script(scene_path, palette_path)
    script: dict[str, Any] | None = None
    allowed_hexes: set[str] = set()
    if script_file is None:
        errors.append(
            "FAIL [no-color-script]: Proje klasorunde color_script.json yok. "
            "Once `python tools/color_palette.py --domain <alan> --mood <duygu> --out-dir <proje>` calistir."
        )
    else:
        try:
            script = json.loads(script_file.read_text(encoding="utf-8"))
            allowed_hexes = {normalize_hex(h) for h in (script.get("allowed_hexes") or [])}
            for hx in (script.get("tokens") or {}).values():
                allowed_hexes.add(normalize_hex(hx))
            for b in (script.get("beats") or {}).values():
                for k in ("bg", "surface", "headline", "accent", "accent_alt"):
                    if b.get(k):
                        allowed_hexes.add(normalize_hex(b[k]))
        except Exception as exc:
            errors.append(f"FAIL [bad-color-script]: {script_file} okunamadi ({exc})")

    # Gate 2: Scene narrative beat declaration
    if is_html:
        beats_found = [m.group(1).lower() for m in DATA_BEAT_RE.finditer(cleaned)]
        if not beats_found:
            errors.append(
                "FAIL [missing-data-beat]: Sahne HTML'inde `data-beat` rolu yok "
                "(hook | context | tension | data | quote | resolution | outro)."
            )
        else:
            invalid = [b for b in beats_found if b not in VALID_BEATS]
            if invalid:
                errors.append(
                    f"FAIL [invalid-data-beat]: Gecersiz data-beat degeri {invalid}. "
                    f"Gecerli roller: {sorted(VALID_BEATS)}"
                )

    # Collect all literal hex colors used in styles/HTML
    found_hexes = sorted({normalize_hex(m.group(0)) for m in HEX_RE.finditer(cleaned)})

    # Gate 1b: Rogue hex check (if color_script.json exists)
    if script is not None and allowed_hexes:
        # Allow pure black/transparent-style shadow base only if not used as bg/text contrast violation
        rogue = [h for h in found_hexes if h not in allowed_hexes]
        if rogue:
            errors.append(
                f"FAIL [rogue-hex]: Palet disi kafadan yazilmis hex renkler bulundu: {rogue}. "
                "palette.css degiskenlerini (`var(--beat-bg)`, `var(--beat-accent)` vb.) veya color_script.json renklerini kullan."
            )

    # Gate 3 & 4: 4:2:0 chroma ceiling & M3 dislike mud check on every literal hex
    chromatic_hues: list[float] = []
    for hx in found_hexes:
        L, C, h = cp.hex_to_oklch(hx)
        if C > 0.225:
            errors.append(
                f"FAIL [chroma-420]: {hx} (OKLCH C={C:.3f} > 0.225) H.264 4:2:0 video sikistirmasinda dagilir/bulaniklasir."
            )
        if cp.is_dislike_mud(L, C, h):
            errors.append(
                f"FAIL [dislike-mud]: {hx} (OKLCH L={L:.2f}, C={C:.2f}, h={h:.0f}) itici koyu camur/zeytin bolgesinde."
            )
        if C >= 0.08:
            # Cluster hues within 25 degrees
            if not any(cp.hue_diff(h, existing) < 25.0 for existing in chromatic_hues):
                chromatic_hues.append(h)

    # Gate 6: Accent hue budget (max 3 distinct chromatic hue clusters per scene)
    if len(chromatic_hues) > 3:
        errors.append(
            f"FAIL [accent-clutter]: Tek sahnede {len(chromatic_hues)} farkli kromatik renk ailesi var (sinir: 3). "
            "60-30-10 kuralina don."
        )

    # Gate 5: APCA contrast & OLED halation check on CSS rules
    var_map = extract_var_map(cleaned, script)
    css_chunks = STYLE_BLOCK_RE.findall(cleaned) if is_html else [cleaned]
    default_bg = var_map.get("--bg-canvas", "#141311")

    for css in css_chunks:
        for sel, body in CSS_RULE_RE.findall(css):
            props: dict[str, str] = {}
            for decl in body.split(";"):
                if ":" not in decl:
                    continue
                k, v = decl.split(":", 1)
                props[k.strip().lower()] = v.strip()
            fg_raw = props.get("color")
            bg_raw = props.get("background-color") or props.get("background")
            fg = resolve_css_color(fg_raw, var_map) if fg_raw else None
            bg = resolve_css_color(bg_raw, var_map) if bg_raw else None

            if fg and bg:
                if {fg, bg} == {"#FFFFFF", "#000000"}:
                    errors.append(
                        f"FAIL [oled-halation]: `{sel.strip()}` icinde saf #FFFFFF / #000000 kullanimi yasak (OLED halation). "
                        "Sahi Warm Stone (#F2EDE4 / #E6E0D5) ve Matte Basalt (#141311) kullan."
                    )
                else:
                    lc = abs(cp.apca_contrast(fg, bg))
                    if lc < 45.0:
                        errors.append(
                            f"FAIL [apca-contrast]: `{sel.strip()}` icinde {fg} / {bg} kontrast cok dusuk (|Lc|={lc:.1f} < 45)."
                        )
            elif fg and not bg and fg == "#FFFFFF" and default_bg == "#000000":
                errors.append(f"FAIL [oled-halation]: `{sel.strip()}` saf beyaz metin + saf siyah zemin.")

    return {
        "ok": len(errors) == 0,
        "file": str(scene_path),
        "color_script": str(script_file) if script_file else None,
        "hex_count": len(found_hexes),
        "chromatic_hue_clusters": len(chromatic_hues),
        "errors": errors,
        "warnings": warnings,
    }


def main(argv: list[str] | None = None) -> int:
    p = argparse.ArgumentParser(description="Validate a scene HTML/CSS file against GenStudio/Sahi color gates.")
    p.add_argument("target", help="Scene HTML or CSS file to validate")
    p.add_argument("--palette", default=None, help="Optional explicit path to color_script.json")
    args = p.parse_args(argv)

    target = Path(args.target)
    if not target.exists():
        print(f"FAIL [missing-file]: {target}", file=sys.stderr)
        return 1

    res = check_scene(target, palette_path=args.palette)
    if res["ok"]:
        print(f"PASS [color_check] {target.name}: {res['hex_count']} hex, {res['chromatic_hue_clusters']} hue cluster(s).")
        return 0
    for err in res["errors"]:
        print(err, file=sys.stderr)
    return 1


if __name__ == "__main__":
    raise SystemExit(main())
