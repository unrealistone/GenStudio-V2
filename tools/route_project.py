#!/usr/bin/env python3
"""Smart Video Router & Project Scaffolder for GenStudio.

Selects the right open-source engines, installed playbooks, CLI tools, quality gates,
and genre-specific risks for the exact video being made right now.
"""
import argparse
import json
import os
import sys
from datetime import datetime

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))

ROUTES = {
    "tutorial-screen": {
        "label": "Screen-Recorded Tutorial / Software Walkthrough",
        "primary_engines": ["FFmpeg Deterministic Pipeline", "HyperFrames (transparent callout/zoom/lower-third overlays)"],
        "optional_engines": ["Remotion (if complex React UI mockups needed; free <=3 users)", "OpenTimelineIO / FCPXML export"],
        "playbooks": [
            "playbooks/lower-thirds/lower-thirds.md",
            "playbooks/design-craft/better-typography.md",
            "playbooks/design-craft/better-motion.md",
            "playbooks/hyperframes-engine/media-use.md",
        ],
        "tools_sequence": [
            "python tools/footage_sync.py analyze <raw_screen.mp4> <out_dir>",
            "python tools/footage_sync.py transcribe <voiceover.wav> <out_dir> --language tr",
            "python tools/footage_sync.py sync-plan <action_log.json> <words.json> <sync_plan.json>",
            "python tools/preview_frames.py --video <draft.mp4> <preview_dir>",
            "python tools/audio_master.py --voice <vo.wav> --music <bgm.mp3> --out <master.wav>",
            "python tools/export_timeline.py <sync_plan.json> <exports/timeline>",
            "python tools/critic_pack.py <final.mp4> <critic_dir>",
        ],
        "risks": [
            "Never cover active UI text or click targets with overlays; inspect target frame first.",
            "Do not cut away mouse clicks or typing steps during speed-ramps.",
            "Lock word-to-click alignment within +/-150ms using faster-whisper word timestamps.",
        ],
    },
    "documentary-history": {
        "label": "Documentary / History / Editorial Video Essay",
        "primary_engines": [
            "Motionsmith (2.5D rack-focus camera, archival paper/document DOF, zoom/whip transitions, selective motion blur, parallel render)",
            "MapLibre GL JS + AWS Terrarium 3D DEM (real topographic maps)",
            "HyperFrames + Motion-Kit (layered 2.5D parallax & editorial typography)",
            "FFmpeg Master Assembly",
        ],
        "optional_engines": [
            "rembg (u2net CPU ONNX transparent cutouts for layered props)",
            "Rough.js (hand-drawn annotations)",
            "Three.js (lightweight WebGL GPU 3D; avoid heavy Blender unless explicitly requested)",
        ],
        "playbooks": [
            "playbooks/map-animation/map-animation.md",
            "playbooks/motion-design/motion-art-direction.md",
            "playbooks/motion-design/shot-composition.md",
            "playbooks/design-craft/better-typography.md",
            "playbooks/hyperframes-engine/hyperframes.md",
        ],
        "tools_sequence": [
            "python tools/media_fetch.py \"<query>\" <assets_dir> --sources cleveland,wikimedia,loc --min-width 1920",
            "python tools/asset_gate.py <assets_dir> --min-width 1920 --zoom 1.15",
            "python tools/preview_frames.py --images-dir <assets_dir> <preview_dir>",
            "python tools/audio_master.py --voice <vo.wav> --music <bgm.mp3> --sfx-plan <sfx.json> --out <master.wav>",
            "python tools/critic_pack.py <final.mp4> <critic_dir>",
        ],
        "risks": [
            "NEVER draw primitive raw <canvas> fillRect walls/buildings or hand-coded 20-point map polygons; use real MapLibre 3D DEM plates, museum prints, or rembg cutouts.",
            "NEVER zoom low-res thumbnails (<1920px) onto a 1080p canvas; inspect archive photos for modern anachronisms (buildings, cars, flags) before use.",
            "Keep motion blur selective (only during fast zoom/whip transitions, maxSamples <= 6), pre-scale large raster assets to display size, and use parallel render with chunk reuse (reused_chunks).",
            "NEVER synthesize SFX (cannons, paper, wind) with Python sine waves; use real commercial-safe SFX from Google Drive.",
            "Leave natural breathing room in pacing; do not run aggressive silence removal on narrative docs.",
        ],
    },
    "storytelling-2d": {
        "label": "2D Animated Storytelling / Illustrated Essay (Avenox / Baris Ozcan Style)",
        "primary_engines": ["HyperFrames + Motion-Kit (GSAP layered 2D scenes + alpha props)", "Built-in Image Generator (multi-image reference chain)"],
        "optional_engines": ["Rough.js / p5.brush (organic ink/brush texture)", "OpenFilm Studio (visual timeline review)"],
        "playbooks": [
            "playbooks/generative-illustration/generative-illustration.md",
            "playbooks/motion-design/animation-principles.md",
            "playbooks/motion-design/motion-art-direction.md",
            "playbooks/motion-design/color-motion.md",
            "playbooks/design-craft/better-motion.md",
            "playbooks/hyperframes-engine/hyperframes.md",
        ],
        "tools_sequence": [
            "python tools/chroma_key.py <prop_raw.png> <prop_alpha.png> --mode green",
            "python tools/asset_gate.py <assets_dir> --min-width 1280",
            "python tools/preview_frames.py --images-dir <assets_dir> <preview_dir>",
            "python tools/audio_master.py --voice <vo.wav> --music <bgm.mp3> --sfx-plan <sfx.json> --out <master.wav>",
            "python tools/critic_pack.py <final.mp4> <critic_dir>",
        ],
        "risks": [
            "Keep an Asset Bible reference image and chain it into every scene generation for visual consistency.",
            "Never substitute empty HTML rounded cards for real illustrated visual metaphors.",
            "Avoid tl.call() DOM mutations in HyperFrames; animate seek-safe GSAP fromTo/to layers.",
        ],
    },
    "explainer-diagram": {
        "label": "Explainer / Architecture / Diagram / Concept Breakdown",
        "primary_engines": ["HyperFrames + Motion-Kit (GSAP + Rough.js + D3 SVG)", "Manim Community (optional for geometric/math proofs)"],
        "optional_engines": ["Motion Canvas (MIT TypeScript voice-synced diagrams)", "Remotion (free <=3 users)"],
        "playbooks": [
            "playbooks/explainer-video/explainer-video.md",
            "playbooks/explainer-video/diagram-animation.md",
            "playbooks/explainer-video/whiteboard-animation.md",
            "playbooks/explainer-video/isometric-animation.md",
            "playbooks/design-craft/better-layout.md",
        ],
        "tools_sequence": [
            "python tools/preview_frames.py --video <scene_preview.mp4> <preview_dir>",
            "python tools/audio_master.py --voice <vo.wav> --music <bgm.mp3> --out <master.wav>",
            "python tools/critic_pack.py <final.mp4> <critic_dir>",
        ],
        "risks": [
            "Introduce one visual idea per beat; clear old elements before cluttering the frame.",
            "Match typography scale and contrast across every diagram node.",
        ],
    },
    "math-geometry-tech": {
        "label": "Math / Geometry / Pattern / Algorithm Explainer (3Blue1Brown Style)",
        "primary_engines": ["Manim Community (MIT, Python CPU Cairo)", "HyperFrames (title cards & hybrid composite)"],
        "optional_engines": ["Motion Canvas (MIT code animations)", "D3 / SVG geometric tessellations"],
        "playbooks": [
            "playbooks/manim-math-geometry/manim.md",
            "playbooks/explainer-video/diagram-animation.md",
            "playbooks/motion-design/animation-principles.md",
        ],
        "tools_sequence": [
            "python tools/setup_env.py --with-optional manim",
            "manim -ql engine/manim-kit/starter_scene.py GenStudioGeometricIntro",
            "python tools/audio_master.py --voice <vo.wav> --music <bgm.mp3> --out <master.wav>",
            "python tools/critic_pack.py <final.mp4> <critic_dir>",
        ],
        "risks": [
            "Use Manim Text/Pango & geometric VMobjects to avoid 2GB LaTeX dependency unless MathTex formulas are strictly needed.",
            "Render low-res (-ql) preview first before -qh 1080p60 final.",
        ],
    },
    "data-chart": {
        "label": "Data Journalism / Animated Charts & Infographics",
        "primary_engines": ["HyperFrames + D3.js + GSAP", "FFmpeg Assembly"],
        "optional_engines": ["Remotion (for CSV-driven batch charts; free <=3 users)"],
        "playbooks": [
            "playbooks/data-animation/chart-animation.md",
            "playbooks/data-animation/animated-infographic.md",
            "playbooks/design-craft/better-colors.md",
            "playbooks/design-craft/better-typography.md",
        ],
        "tools_sequence": [
            "python tools/preview_frames.py --video <chart_draft.mp4> <preview_dir>",
            "python tools/audio_master.py --voice <vo.wav> --music <bgm.mp3> --out <master.wav>",
            "python tools/critic_pack.py <final.mp4> <critic_dir>",
        ],
        "risks": [
            "Verify every single number, unit, and source citation before rendering.",
            "Highlight only the 1-2 hero data points using the brand accent color.",
        ],
    },
    "map-geopolitics": {
        "label": "Editorial Map Animation / Geopolitics / Travel / History Routes (Vox Style)",
        "primary_engines": ["HyperFrames + MapLibre GL / D3-Geo + SVG Route Strokes", "FFmpeg Assembly"],
        "optional_engines": ["High-res historical maps via media_fetch.py (LoC / Wikimedia)"],
        "playbooks": [
            "playbooks/map-animation/map-animation.md",
            "playbooks/motion-design/shot-composition.md",
            "playbooks/design-craft/better-colors.md",
        ],
        "tools_sequence": [
            "python tools/media_fetch.py \"<map query>\" <assets_dir> --sources loc,wikimedia --min-width 2000",
            "python tools/asset_gate.py <assets_dir> --min-width 1920",
            "python tools/critic_pack.py <final.mp4> <critic_dir>",
        ],
        "risks": [
            "Never draw off-theme glowing radar/HUD reticles on historical maps unless brand style demands sci-fi.",
            "Keep place labels legible at 1080p with soft halo/backing; animate camera ease-in-out smoothly.",
        ],
    },
    "shorts-kinetic": {
        "label": "YouTube Shorts / Reels / TikTok (9:16 Kinetic Typography & Captions)",
        "primary_engines": ["HyperFrames + Motion-Kit (9:16 1080x1920)", "Subtitle-Kit (word-level kinetic ASS) / PyCaps"],
        "optional_engines": ["Auto-Editor (tight vertical pacing)", "Remotion Captions (free <=3 users)"],
        "playbooks": [
            "playbooks/short-form-vertical/short-form-video.md",
            "playbooks/short-form-vertical/caption-animation.md",
            "playbooks/kinetic-typography/kinetic-typography.md",
            "playbooks/motion-design/beat-sync-editing.md",
        ],
        "tools_sequence": [
            "python tools/footage_sync.py transcribe <vo.wav> <out_dir> --language tr",
            "python engine/subtitle-kit/make_ass.py <out_dir>/words.json <out_dir>/kinetic.ass --aspect 9:16",
            "python tools/audio_master.py --voice <vo.wav> --music <bgm.mp3> --out <master.wav>",
            "python tools/critic_pack.py <final_9x16.mp4> <critic_dir>",
        ],
        "risks": [
            "Respect 9:16 platform safe zones (bottom 22% and right 15% are covered by Shorts/Reels/TikTok UI buttons!).",
            "Hook visually within the first 0.5 seconds.",
        ],
    },
    "talking-head-broll": {
        "label": "Talking-Head Commentary / Podcast / News + Timed B-Roll & Lower Thirds",
        "primary_engines": ["Auto-Editor + FFmpeg", "HyperFrames (transparent alpha lower thirds & B-roll cutaways)"],
        "optional_engines": ["OpenTimelineIO / Resolve FCPXML export", "Pedalboard voice cleanup"],
        "playbooks": [
            "playbooks/b-roll-talking-head/talking-head-b-roll.md",
            "playbooks/lower-thirds/lower-thirds.md",
            "playbooks/motion-design/beat-sync-editing.md",
            "playbooks/hyperframes-engine/media-use.md",
        ],
        "tools_sequence": [
            "python tools/footage_sync.py transcribe <raw_cam.mp4> <out_dir> --language tr",
            "python tools/footage_sync.py rough-cut <raw_cam.mp4> <exports/cut.fcpxml> --export resolve --margin 0.18s",
            "python tools/audio_master.py --voice <cam_audio.wav> --polish --music <bgm.mp3> --out <master.wav>",
            "python tools/critic_pack.py <final.mp4> <critic_dir>",
        ],
        "risks": [
            "Approve semantic/content cuts with the user before deleting sentences.",
            "Keep B-roll tightly relevant to the exact words spoken; avoid random generic stock footage.",
        ],
    },
    "hybrid": {
        "label": "Hybrid Multi-Technique Video (Combine Engines Scene-by-Scene)",
        "primary_engines": ["FFmpeg Master Assembly", "HyperFrames + Motion-Kit", "Select per scene: Screen Recording / Archives / 2D Illustration / Manim / Map"],
        "optional_engines": ["OpenTimelineIO / FCPXML", "Remotion", "Motion Canvas", "OpenFilm"],
        "playbooks": [
            "playbooks/motion-design/motion-art-direction.md",
            "playbooks/motion-design/shot-composition.md",
            "playbooks/design-craft/better-motion.md",
            "playbooks/hyperframes-engine/hyperframes.md",
            "playbooks/hyperframes-engine/reverse-any-video.md",
        ],
        "tools_sequence": [
            "python tools/check_env.py",
            "python tools/asset_gate.py <assets_dir>",
            "python tools/preview_frames.py --images-dir <assets_dir> <preview_dir>",
            "python tools/audio_master.py --voice <vo.wav> --music <bgm.mp3> --out <master.wav>",
            "python tools/critic_pack.py <final.mp4> <critic_dir>",
        ],
        "risks": [
            "Unify color palette, typography, grain, and loudness (-14 LUFS / 48kHz) across mixed scene engines so cuts feel like one film.",
        ],
    },
}


def scaffold_project(project_dir: str, title: str, genre: str, brand: str, aspect: str, route: dict) -> str:
    for sub in ["raw", "audio", "assets", "scenes", "preview", "exports", "critic"]:
        os.makedirs(os.path.join(project_dir, sub), exist_ok=True)
    proj_md = os.path.join(project_dir, "PROJECT.md")
    if not os.path.exists(proj_md):
        lines = [
            f"# {title}",
            "",
            f"- **Oluşturulma:** {datetime.now().strftime('%Y-%m-%d %H:%M')}",
            f"- **Tür:** `{genre}` ({route['label']})",
            f"- **Marka Profili:** `brands/{brand}/BRAND.md`",
            f"- **Format / Oran:** `{aspect}`",
            "- **Mevcut Aşama:** 1 - Planlama ve kaynak toplama",
            "",
            "## Seçilen Motorlar ve Yetenekler",
            "- **Ana motorlar:** " + "; ".join(route["primary_engines"]),
            "- **Okunacak uzmanlık kılavuzları (playbooks):**",
            *[f"  - `{p}`" for p in route["playbooks"]],
            "",
            "## Klasör Yapısı (Göreli Yollar)",
            "- `raw/` — Ham ekran kayıtları ve kamera görüntüleri",
            "- `audio/` — Seslendirme (ElevenLabs vb.), müzik, gerçek SFX ve master ses",
            "- `assets/` — Onaylı yüksek çözünürlüklü görseller, illüstrasyonlar, haritalar",
            "- `scenes/` — HyperFrames / Manim / Remotion sahne kodları",
            "- `preview/` — Render öncesi tek-kare önizlemeler ve onay görselleri",
            "- `exports/` — Final MP4 ve isteğe bağlı `.otio` / `.fcpxml` kurgu dosyaları",
            "- `critic/` — `critic_pack.py` kontrol şeritleri ve ses raporları",
            "",
            "## Onaylı Kararlar",
            "- (Henüz kullanıcı onayı eklenmedi)",
            "",
            "## Sıradaki Adım",
            "- Brief ve sahne planını netleştir.",
            "",
        ]
        with open(proj_md, "w", encoding="utf-8", newline="\n") as f:
            f.write("\n".join(lines))
    return proj_md


def main() -> None:
    p = argparse.ArgumentParser(description="Route a GenStudio video project to the right engines, playbooks, and tools.")
    p.add_argument("--list", action="store_true", help="List all supported video genres.")
    p.add_argument("--genre", choices=list(ROUTES.keys()), default="hybrid", help="Video genre.")
    p.add_argument("--brand", default="_template", help="Brand profile folder under brands/.")
    p.add_argument("--aspect", choices=["16:9", "9:16", "1:1", "4:5"], default="16:9")
    p.add_argument("--title", default="Yeni Video Projesi")
    p.add_argument("--scaffold-dir", default="", help="Optional Google Drive or local project folder to scaffold.")
    p.add_argument("--json", action="store_true", help="Print JSON output.")
    args = p.parse_args()

    if args.list:
        for k, v in ROUTES.items():
            print(f"  {k:22} -> {v['label']}")
        return

    route = ROUTES[args.genre]
    existing_playbooks = [
        pb for pb in route["playbooks"]
        if os.path.isfile(os.path.join(ROOT, pb))
    ]
    result = {
        "genre": args.genre,
        "label": route["label"],
        "brand": f"brands/{args.brand}/BRAND.md",
        "aspect": args.aspect,
        "primary_engines": route["primary_engines"],
        "optional_engines": route["optional_engines"],
        "playbooks_to_read": existing_playbooks,
        "tools_sequence": route["tools_sequence"],
        "risks": route["risks"],
    }

    if args.scaffold_dir:
        result["project_md"] = scaffold_project(
            args.scaffold_dir, args.title, args.genre, args.brand, args.aspect, route
        )

    if args.json:
        print(json.dumps(result, indent=2, ensure_ascii=False))
        return

    print(f"=== GenStudio Router: {result['label']} ({args.aspect}) ===")
    print(f"Marka: {result['brand']}")
    print("\nAna Motorlar:")
    for e in result["primary_engines"]:
        print(f"  - {e}")
    print("Opsiyonel Motorlar:")
    for e in result["optional_engines"]:
        print(f"  - {e}")
    print("\nBu video icin okunacak uzmanlik kilavuzlari (Playbooks):")
    for pb in result["playbooks_to_read"]:
        print(f"  - {pb}")
    print("\nUretim ve Kalite Kapisi Sirasi:")
    for step in result["tools_sequence"]:
        print(f"  1. {step}")
    print("\nBu Turdeki Riskler ve Koruma Kurallari:")
    for r in result["risks"]:
        print(f"  ! {r}")
    if "project_md" in result:
        print(f"\n[OK] Proje klasoru hazirlandi: {result['project_md']}")


if __name__ == "__main__":
    main()
