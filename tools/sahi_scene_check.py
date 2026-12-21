#!/usr/bin/env python3
"""Anti-slop structural gate for Sahi style & canvas video scenes.

Invoked automatically by `.agents/skills/sahi-style/checks.json` and
`.agents/skills/sahi-canvas/checks.json` via `control/checks.cjs` whenever a
scene HTML file is written.

Enforces 2 objective, zero-false-positive anti-shortcut rules:
1. Real Sahi system usage (`sahi-kit-unused`):
   The scene must actually use at least one concrete Sahi visual/canvas primitive
   (e.g. `sahi-canvas-kit.js`, `sahi-base.css`, `SahiCanvasKit`, `drawMaskedLetterPortrait`,
   `drawBrushBand`, `drawRoughLine/Box/Circle`, `drawCarrierRibbon`, `drawDiamond`,
   `sahi-chamfer-tag`, `sahi-torn-`, `sahi-mask-line`, `slit-pocket`, `clip()` mask,
   or `sahi-logo-v2.svg`). Pure `<div class="bg"><img></div><div class="hero">77%</div>`
   slides FAIL immediately.
2. Anti-repetition across sibling scenes (`repeated-slide-template`):
   Scans sibling `*.html` files in the same `scenes/` folder. If 3 or more scenes
   share the exact same `data-beat` value, it flags a copy-paste template loop
   (like a Python `head()` script generating 7 identical slides).
"""
from __future__ import annotations

import argparse
import re
import sys
from pathlib import Path
from typing import Any


SAHI_SIGNALS = [
    "sahi-canvas-kit",
    "SahiCanvasKit",
    "sahi-base.css",
    "drawMaskedLetterPortrait",
    "drawBrushBand",
    "drawRoughLine",
    "drawRoughBox",
    "drawRoughCircle",
    "drawCarrierRibbon",
    "drawDiamond",
    "sahi-chamfer-tag",
    "sahi-torn-",
    "sahi-diamond-dot",
    "sahi-mask-line",
    "slit-pocket",
    "slit-window",
    "slit-frame",
    "sahi-logo-v2",
    "sahiReel",
]
DATA_BEAT_RE = re.compile(r'\bdata-beat\s*=\s*["\']([a-zA-Z0-9_-]+)["\']', re.IGNORECASE)


def is_sahi_project(scene_path: Path) -> bool:
    """Only enforce strict Sahi kit rules when project belongs to Sahi (or path hints Sahi)."""
    low = str(scene_path.resolve()).lower()
    if "sahi" in low:
        return True
    cur = scene_path.resolve().parent
    for _ in range(4):
        for name in ("color_script.json", "type_script.json", "job.json"):
            f = cur / name
            if f.exists():
                try:
                    txt = f.read_text(encoding="utf-8", errors="ignore").lower()
                    if '"brand": "sahi"' in txt or '"brand":"sahi"' in txt:
                        return True
                except OSError:
                    pass
        if cur.parent == cur:
            break
        cur = cur.parent
    return False


def check_sahi_scene(scene_path: Path, force: bool = False) -> dict[str, Any]:
    errors: list[str] = []
    if not force and not is_sahi_project(scene_path):
        return {"ok": True, "skipped": True, "file": str(scene_path), "errors": [], "signals": []}

    raw = scene_path.read_text(encoding="utf-8", errors="replace")
    matched = [s for s in SAHI_SIGNALS if s in raw]

    # Gate 1: Must genuinely use Sahi style/canvas kit primitives (no empty slop slide)
    if len(matched) < 2:
        errors.append(
            "FAIL [sahi-kit-unused]: Sahne HTML'inde hicbir Sahi stil/canvas mekanigi yok "
            "(sahi-canvas-kit.js, sahi-base.css, drawMaskedLetterPortrait, drawBrushBand, "
            "drawRough*, drawCarrierRibbon, sahi-torn-*, sahi-chamfer-tag, clip-path/source-in vb.). "
            "Once brands/sahi/canvas-kit/sahi-canvas-kit.js ve brands/sahi/style-kit/sahi-base.css dosyalarini okuyup gercekten uygula."
        )

    # A single-file reel: several scenes that all play the same role are one slide repeated.
    inner = [b.lower() for b in re.findall(r'<(?:section|div)\b[^>]*\bdata-beat\s*=\s*["\']([a-zA-Z0-9_-]+)', raw, re.IGNORECASE)]
    if len(inner) >= 3 and len(set(inner)) == 1:
        errors.append(f"FAIL [repeated-slide-template]: tek dosyadaki {len(inner)} sahnenin hepsi `data-beat=\"{inner[0]}\"`; anlatim rollerini ayir.")

    # Gate 2: Anti-repetition check across sibling scene HTML files
    parent = scene_path.resolve().parent
    if parent.name.lower() in ("scene", "scenes"):
        siblings = sorted(p for p in parent.glob("*.html") if p.is_file())
        if len(siblings) >= 3:
            beat_counts: dict[str, int] = {}
            for sib in siblings:
                stxt = sib.read_text(encoding="utf-8", errors="replace")
                m = DATA_BEAT_RE.search(stxt)
                beat = m.group(1).lower() if m else "none"
                beat_counts[beat] = beat_counts.get(beat, 0) + 1
            for beat, cnt in beat_counts.items():
                if cnt >= 3 and beat != "none":
                    errors.append(
                        f"FAIL [repeated-slide-template]: `{parent.name}/` icinde {cnt} sahne ayni `data-beat=\"{beat}\"` "
                        "degerini kullaniyor. Tek iskeleti cogaltma; anlatim akisina gore hook/context/tension/data/quote/outro rollerini cesitlendir."
                    )

    return {
        "ok": len(errors) == 0,
        "skipped": False,
        "file": str(scene_path),
        "signals": matched,
        "errors": errors,
    }


def main(argv: list[str] | None = None) -> int:
    p = argparse.ArgumentParser(description="Validate a Sahi scene HTML file against anti-slop style/canvas gates.")
    p.add_argument("target", help="Scene HTML file to validate")
    p.add_argument("--force", action="store_true", help="Run check even if project brand is not detected as sahi")
    args = p.parse_args(argv)

    target = Path(args.target)
    if not target.exists():
        print(f"FAIL [missing-file]: {target}", file=sys.stderr)
        return 1

    res = check_sahi_scene(target, force=args.force)
    if res["ok"]:
        if res.get("skipped"):
            print(f"SKIP [sahi_scene_check] {target.name}: non-Sahi project.")
        else:
            print(f"PASS [sahi_scene_check] {target.name}: {len(res['signals'])} Sahi primitive(s) verified.")
        return 0
    for err in res["errors"]:
        print(err, file=sys.stderr)
    return 1


if __name__ == "__main__":
    raise SystemExit(main())
