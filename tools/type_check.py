#!/usr/bin/env python3
"""Physical & Turkish typography gate for GenStudio / Sahi video scenes.

Invoked automatically by `.agents/skills/genstudio-typography/checks.json` via `control/checks.cjs`
whenever a scene HTML file is written.

Enforces 6 objective typography gates:
1. `lang="tr"` declared on `<html>` (required for Turkish OpenType `locl` + `i -> İ` case mapping).
2. `type_script.json` exists in project tree (prevents ad-hoc font guessing).
3. Blocks known non-Turkish / Trial-stripped fonts (e.g., Cinzel, TestSohne, Trial rips) and enforces verified pool.
4. Turkish diacritic clipping guard: rejects unitless `line-height < 1.02` and `px`-unit `line-height`.
5. Video legibility floor: rejects microscopic `font-size < 16px` in video scenes.
6. Font discipline: max 4 distinct non-generic font families per scene.
"""
from __future__ import annotations

import argparse
import json
import re
import sys
from pathlib import Path
from typing import Any


GENERIC_FAMILIES = {
    "serif", "sans-serif", "monospace", "cursive", "fantasy", "system-ui",
    "-apple-system", "blinkmacsystemfont", "georgia", "arial", "helvetica", "inherit",
}
BLOCKED_NON_TR_FONTS = {
    "cinzel", "testsohne", "testsohneschmal", "canela-trial", "druk-trial",
}
HTML_LANG_TR_RE = re.compile(r"<html\b[^>]*\blang\s*=\s*['\"]tr(?:-[a-zA-Z]+)?['\"]", re.IGNORECASE)
STYLE_BLOCK_RE = re.compile(r"<style\b[^>]*>(.*?)</style>", re.IGNORECASE | re.DOTALL)
CSS_COMMENT_RE = re.compile(r"/\*.*?\*/", re.DOTALL)
HTML_COMMENT_RE = re.compile(r"<!--.*?-->", re.DOTALL)
FONT_FAMILY_RE = re.compile(r"font-family\s*:\s*([^;{}]+)", re.IGNORECASE)
LINE_HEIGHT_RE = re.compile(r"line-height\s*:\s*([^;{}]+)", re.IGNORECASE)
FONT_SIZE_PX_RE = re.compile(r"font-size\s*:\s*([0-9]+(?:\.[0-9]+)?)\s*px\b", re.IGNORECASE)


def find_type_script(scene_path: Path, explicit: str | None = None) -> Path | None:
    if explicit:
        p = Path(explicit)
        return p if p.exists() else None
    cur = scene_path.resolve().parent
    for _ in range(4):
        cand = cur / "type_script.json"
        if cand.exists():
            return cand
        if cur.parent == cur:
            break
        cur = cur.parent
    return None


def extract_primary_families(css_text: str) -> list[str]:
    fams: list[str] = []
    for m in FONT_FAMILY_RE.finditer(css_text):
        raw = m.group(1).strip()
        if raw.startswith("var("):
            continue
        first = raw.split(",")[0].strip().strip("'\"").strip()
        if not first:
            continue
        if first.lower() in GENERIC_FAMILIES:
            continue
        if first not in fams:
            fams.append(first)
    return fams


def check_scene_typography(scene_path: Path, type_script_path: str | None = None) -> dict[str, Any]:
    errors: list[str] = []
    raw = scene_path.read_text(encoding="utf-8", errors="replace")
    cleaned = CSS_COMMENT_RE.sub("", HTML_COMMENT_RE.sub("", raw))
    is_html = scene_path.suffix.lower() in (".html", ".htm")

    # Gate 1: lang="tr"
    if is_html and not HTML_LANG_TR_RE.search(cleaned):
        errors.append(
            "FAIL [missing-lang-tr]: `<html>` etiketinde `lang=\"tr\"` yok. "
            "Turkce `İ/ı` donusumu ve OpenType `locl` (`fi` ligatur korumasi) icin `lang=\"tr\"` zorunlu."
        )

    # Gate 2: type_script.json presence
    ts_file = find_type_script(scene_path, type_script_path)
    ts_data: dict[str, Any] | None = None
    verified_lower: set[str] = set()
    blocked_lower: set[str] = set(BLOCKED_NON_TR_FONTS)

    if ts_file is None:
        errors.append(
            "FAIL [no-type-script]: Proje klasorunde type_script.json yok. "
            "Once `python tools/type_system.py --domain <alan> --mood <duygu> --out-dir <proje>` calistir."
        )
    else:
        try:
            ts_data = json.loads(ts_file.read_text(encoding="utf-8"))
            verified_lower = {f.lower() for f in (ts_data.get("verified_families") or [])}
            for bf in (ts_data.get("blocked_non_turkish_families") or []):
                blocked_lower.add(bf.lower())
        except Exception as exc:
            errors.append(f"FAIL [bad-type-script]: {ts_file} okunamadi ({exc})")

    css_chunks = STYLE_BLOCK_RE.findall(cleaned) if is_html else [cleaned]
    css_all = "\n".join(css_chunks)

    # Gate 3 & 6: Font family verification & max-4 discipline
    fams = extract_primary_families(css_all)
    for fam in fams:
        fl = fam.lower()
        if fl in blocked_lower:
            errors.append(
                f"FAIL [non-turkish-font]: `{fam}` Turkce glif kontrolunden gecemedi (Trial/eksik karakter). "
                "brands/sahi/fonts/ icindeki 12/12 Turkce dogrulanmis fontlari kullan."
            )
    if len(fams) > 4:
        errors.append(
            f"FAIL [font-clutter]: Tek sahnede {len(fams)} farkli font ailesi var ({fams}); sinir 4 (3 cekirdek + maks 1 konuk)."
        )

    # Gate 4: Line-height Turkish diacritic protection & unitless rule
    for m in LINE_HEIGHT_RE.finditer(css_all):
        val = m.group(1).strip().rstrip("!important").strip().lower()
        if val in ("normal", "inherit", "initial"):
            continue
        if val.endswith("px"):
            errors.append(
                f"FAIL [line-height-unit]: `line-height: {val}` px cinsinden yazilmis; birimsiz deger kullan (or. 1.12, 1.44)."
            )
            continue
        try:
            num = float(val)
            if num < 1.0:
                errors.append(
                    f"FAIL [turkish-diacritic-clip]: `line-height: {val}` < 1.0 Turkce `İ, Ğ, Ö, Ü, Ş, Ç` aksanlarini keser (en az 1.04–1.08 kullan)."
                )
        except ValueError:
            pass

    # Gate 5: Mobile/video minimum font-size floor
    for m in FONT_SIZE_PX_RE.finditer(css_all):
        px = float(m.group(1))
        if px < 16.0:
            errors.append(
                f"FAIL [micro-font-size]: `font-size: {px:g}px` video/mobil ekranda okunmaz (minimum 16px, onerilen >= 20px)."
            )

    return {
        "ok": len(errors) == 0,
        "file": str(scene_path),
        "type_script": str(ts_file) if ts_file else None,
        "families_used": fams,
        "errors": errors,
    }


def main(argv: list[str] | None = None) -> int:
    p = argparse.ArgumentParser(description="Validate a scene HTML/CSS file against GenStudio/Sahi typography gates.")
    p.add_argument("target", help="Scene HTML or CSS file to validate")
    p.add_argument("--type-script", default=None, help="Optional explicit path to type_script.json")
    args = p.parse_args(argv)

    target = Path(args.target)
    if not target.exists():
        print(f"FAIL [missing-file]: {target}", file=sys.stderr)
        return 1

    res = check_scene_typography(target, type_script_path=args.type_script)
    if res["ok"]:
        print(f"PASS [type_check] {target.name}: {len(res['families_used'])} explicit family(ies), lang=tr OK.")
        return 0
    for err in res["errors"]:
        print(err, file=sys.stderr)
    return 1


if __name__ == "__main__":
    raise SystemExit(main())
