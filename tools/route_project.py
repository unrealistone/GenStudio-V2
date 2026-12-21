#!/usr/bin/env python3
"""Smart Video Router & Project Scaffolder for GenStudio.

Selects the right open-source engines, installed playbooks, CLI tools, quality gates,
and genre-specific risks for the exact video being made right now.
"""
import argparse
import json
import os
import sys
import subprocess
import unicodedata
from datetime import datetime

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))

UNIVERSAL_RISKS = [
    "NEVER substitute raw primitive shapes or coarse hand-coded polygons for real high-resolution visual assets, authentic media, or real geographic/data sources.",
    "NEVER zoom low-resolution thumbnails onto a full-frame canvas; visually inspect every sourced or generated visual for subject, context, or brand accuracy before rendering.",
    "Keep motion blur selective (fast transitions only), pre-scale oversized raster assets to display size, and re-render only changed segments on revisions.",
    "NEVER synthesize realistic SFX with code waveforms; use commercial-safe SFX from Google Drive.",
]

ASPECT_ADDONS = {
    "9:16": {
        "playbooks": [
            "playbooks/short-form-vertical/short-form-video.md",
            "playbooks/short-form-vertical/caption-animation.md",
        ],
        "risks": [
            "Respect 9:16 platform safe zones (keep key subjects, titles, and captions clear of bottom 22% and right 15% platform UI overlays).",
            "Compose natively for 1080x1920 vertical framing; never lazily crop or letterbox a 16:9 layout.",
        ],
    },
}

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
            "Prepare sync_plan.json from verified action timestamps and words.json; sync-exec is implemented, automatic sync-plan is not.",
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
        "label": "Documentary / Editorial Video Essay (History, Business, Finance, Science, Culture)",
        "primary_engines": [
            "HyperFrames + Motion-Kit (layered 2.5D parallax & editorial typography; 16:9 or 9:16)",
            "MapLibre GL JS + AWS Terrarium 3D DEM (real topographic maps when geography is needed)",
            "FFmpeg Master Assembly",
        ],
        "optional_engines": [
            "Motionsmith (manuvegax/motionsmith, if installed locally; supports 16:9 and 9:16; otherwise use an appropriate verified installed alternative or install if within the approved task and no extra charge with the same asset/depth standards)",
            "rembg (u2net CPU ONNX transparent cutouts for layered props)",
            "D3.js / Rough.js (editorial charts & hand-drawn annotations)",
            "Three.js (lightweight WebGL GPU 3D; avoid heavy Blender unless explicitly requested)",
        ],
        "playbooks": [
            "playbooks/map-animation/map-animation.md",
            "playbooks/motion-design/motion-art-direction.md",
            "playbooks/motion-design/shot-composition.md",
            "playbooks/design-craft/better-typography.md",
            "playbooks/hyperframes-engine/hyperframes.md",
            "playbooks/hyperframes-engine/motion-doctrine.md",
        ],
        "tools_sequence": [
            "python tools/media_fetch.py \"<query>\" <assets_dir> --sources cleveland,wikimedia,loc --min-width 1920",
            "python tools/asset_gate.py <assets_dir> (mixed-asset integrity; check fullscreen/placement dimensions separately)",
            "python tools/preview_frames.py --images-dir <assets_dir> <preview_dir>",
            "python tools/audio_master.py --voice <vo.wav> --music <bgm.mp3> --sfx-plan <sfx.json> --out <master.wav>",
            "python tools/critic_pack.py <final.mp4> <critic_dir>",
        ],
        "risks": [
            "Match visual sourcing to the subject domain (archival collections for history; authentic high-res photography, official media, verified charts, or clean generated assets for modern topics).",
            "Leave natural breathing room in pacing; do not run aggressive silence removal on narrative essays.",
        ],
    },
    "storytelling-2d": {
        "label": "2D Animated Storytelling / Illustrated Essay",
        "primary_engines": ["HyperFrames + Motion-Kit (GSAP layered 2D scenes + alpha props)", "Built-in Image Generator (multi-image reference chain)"],
        "optional_engines": [
            "Motionsmith (if installed locally; supports 16:9 and 9:16)",
            "rembg (u2net CPU ONNX transparent cutouts)",
            "Rough.js / p5.brush (organic ink/brush texture)",
            "OpenFilm Studio (visual timeline review)",
        ],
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
            "python tools/asset_gate.py <assets_dir> (mixed-asset integrity; check fullscreen/placement dimensions separately)",
            "python tools/preview_frames.py --images-dir <assets_dir> <preview_dir>",
            "python tools/audio_master.py --voice <vo.wav> --music <bgm.mp3> --sfx-plan <sfx.json> --out <master.wav>",
            "python tools/critic_pack.py <final.mp4> <critic_dir>",
        ],
        "risks": [
            "Keep an Asset Bible reference image and chain it into every scene generation for visual consistency.",
            "Never substitute empty rounded cards for real illustrated visual metaphors.",
            "Avoid seek-unsafe DOM mutations; animate deterministic timeline layers.",
        ],
    },
    "explainer-diagram": {
        "label": "Explainer / Company & Concept Breakdown / Diagram / Architecture",
        "primary_engines": ["HyperFrames + Motion-Kit (GSAP + Rough.js + D3 SVG; 16:9 or 9:16)", "Manim Community (optional for geometric/math proofs)"],
        "optional_engines": [
            "Motionsmith (if installed locally; supports 16:9 and 9:16)",
            "rembg (u2net CPU ONNX transparent cutouts for layered editorial props)",
            "Motion Canvas (MIT TypeScript voice-synced diagrams)",
            "Remotion (free <=3 users)",
        ],
        "playbooks": [
            "playbooks/explainer-video/explainer-video.md",
            "playbooks/explainer-video/diagram-animation.md",
            "playbooks/explainer-video/whiteboard-animation.md",
            "playbooks/explainer-video/isometric-animation.md",
            "playbooks/motion-design/motion-art-direction.md",
            "playbooks/design-craft/better-layout.md",
        ],
        "tools_sequence": [
            "python tools/asset_gate.py <assets_dir> (mixed-asset integrity; check fullscreen/placement dimensions separately)",
            "python tools/preview_frames.py --video <scene_preview.mp4> <preview_dir>",
            "python tools/audio_master.py --voice <vo.wav> --music <bgm.mp3> --sfx-plan <sfx.json> --out <master.wav>",
            "python tools/critic_pack.py <final.mp4> <critic_dir>",
        ],
        "risks": [
            "Introduce one visual idea per beat; clear old elements before cluttering the frame.",
            "Match typography scale and contrast across every diagram node.",
        ],
    },
    "math-geometry-tech": {
        "label": "Math / Geometry / Pattern / Algorithm Explainer",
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
        "label": "Data Journalism / Finance & Market Visuals / Animated Charts & Infographics",
        "primary_engines": ["HyperFrames + D3.js + GSAP (16:9 or 9:16)", "FFmpeg Assembly"],
        "optional_engines": [
            "Motionsmith (if installed locally; supports 16:9 and 9:16)",
            "rembg (u2net CPU ONNX transparent cutouts)",
            "Remotion (for CSV-driven batch charts; free <=3 users)",
        ],
        "playbooks": [
            "playbooks/data-animation/chart-animation.md",
            "playbooks/data-animation/animated-infographic.md",
            "playbooks/motion-design/motion-art-direction.md",
            "playbooks/design-craft/better-colors.md",
            "playbooks/design-craft/better-typography.md",
        ],
        "tools_sequence": [
            "python tools/asset_gate.py <assets_dir> (mixed-asset integrity; check fullscreen/placement dimensions separately)",
            "python tools/preview_frames.py --video <chart_draft.mp4> <preview_dir>",
            "python tools/audio_master.py --voice <vo.wav> --music <bgm.mp3> --sfx-plan <sfx.json> --out <master.wav>",
            "python tools/critic_pack.py <final.mp4> <critic_dir>",
        ],
        "risks": [
            "Verify every single number, unit, and source citation before rendering.",
            "Highlight only the 1-2 hero data points using the brand accent color.",
        ],
    },
    "map-geopolitics": {
        "label": "Editorial Map Animation / Geopolitics / Travel / Routes",
        "primary_engines": ["HyperFrames + MapLibre GL / D3-Geo + SVG Route Strokes (16:9 or 9:16)", "FFmpeg Assembly"],
        "optional_engines": [
            "Motionsmith (if installed locally; supports 16:9 and 9:16)",
            "rembg (u2net CPU ONNX transparent cutouts)",
            "High-res historical maps via media_fetch.py (LoC / Wikimedia)",
        ],
        "playbooks": [
            "playbooks/map-animation/map-animation.md",
            "playbooks/motion-design/shot-composition.md",
            "playbooks/design-craft/better-colors.md",
        ],
        "tools_sequence": [
            "python tools/media_fetch.py \"<map query>\" <assets_dir> --sources loc,wikimedia --min-width 2000",
            "python tools/asset_gate.py <assets_dir> (mixed-asset integrity; check fullscreen/placement dimensions separately)",
            "python tools/preview_frames.py --images-dir <assets_dir> <preview_dir>",
            "python tools/audio_master.py --voice <vo.wav> --music <bgm.mp3> --sfx-plan <sfx.json> --out <master.wav>",
            "python tools/critic_pack.py <final.mp4> <critic_dir>",
        ],
        "risks": [
            "Never draw off-theme glowing radar/HUD reticles on maps unless brand style demands sci-fi.",
            "Keep place labels legible at target resolution with soft halo/backing; animate camera ease-in-out smoothly.",
        ],
    },
    "motion-showreel": {
        "label": "Motion Design Showreel / Ürün Showreel’i / Kinetik Marka Filmi",
        "primary_engines": [
            "GiveMotion, HyperFrames + GSAP + SVG, FT-Motion (Canvas, shape morph, easing graph, 3D) and Motionsmith (deterministic parallel render): compare available engines with actual scene requirements",
            "FFmpeg local master",
        ],
        "optional_engines": ["ReelForge GPU (native GLSL/SDF, only when OpenGL context probe passes)", "FT-Motion electronic score (shared beat clock)", "earshot (if installed; real/foley sounds and measured listening to audio)"],
        "playbooks": [
            "playbooks/motion-design/motion-showreel.md",
            "playbooks/motion-design/motion-reel-recipes.md",
            "playbooks/motion-design/motion-art-direction.md",
            "playbooks/motion-design/shot-composition.md",
            "playbooks/design-craft/better-typography.md",
            "playbooks/motion-design/beat-sync-editing.md",
            "playbooks/hyperframes-engine/motion-doctrine.md",
            "playbooks/hyperframes-engine/cut-the-curve.md",
            "playbooks/motion-design/video-shotcraft-guide.md",
            "playbooks/motion-design/remotion-craft-patterns.md",
            "playbooks/design-craft/composition-design-review.md",
            "playbooks/design-craft/design-system-importer.md",
        ],
        "tools_sequence": [
            "python tools/production_run.py catalog (compare compatible installed operators)",
            "python tools/setup_env.py --with-motion-engines --skip-pip --skip-npm (only when selected native motion engine is unavailable)",
            "python tools/setup_env.py --with-showreel --skip-pip (only when HyperFrames selected and unavailable)",
            "python tools/asset_gate.py <visual_assets> --min-width <output_short_edge>",
            "python tools/chroma_key.py <flat_background_photo> <cutout.png> (only for a flat-colour background)",
            "node tools/showreel_check.cjs <composition/index.html> <checks.json> (HyperFrames/GSAP scenes)",
            "Measure picture-versus-sound offset on the rendered file and lead the hits by the measured frames.",
            "python tools/critic_pack.py <review.mp4> <critic_dir>",
            "Compare the real-speed audiovisual review and adjacent transition frames with the locked creative brief.",
        ],
        "risks": [
            "Choose an action and transforming motif from the subject before choosing scene layouts.",
            "Keep a common scene-space carrier through transitions; check the rendered handoff at frame level.",
            "Measure actual glyph marks alongside the optical balance of the full canvas.",
            "A successful render or geometry report does not pass the creative review.",
            "Record source URL, licence and author of every found sound/photo; personal-test material is not cleared for publishing.",
        ],
    },
    "shorts-kinetic": {
        "label": "Vertical Short-Form / Shorts / Reels / TikTok (9:16 Editorial, Explainer & Kinetic)",
        "primary_engines": [
            "HyperFrames + Motion-Kit (9:16 1080x1920 layered editorial visuals & kinetic typography)",
            "Subtitle-Kit (word-level kinetic ASS) / PyCaps",
            "FFmpeg Master Assembly",
        ],
        "optional_engines": [
            "Motionsmith (manuvegax/motionsmith, if installed locally; supports 9:16 reel 1080x1920; otherwise use an appropriate verified installed alternative or install if within the approved task and no extra charge with the same asset/depth standards)",
            "rembg (u2net CPU ONNX transparent cutouts for layered props)",
            "D3.js / MapLibre GL (data charts or maps when topic needs them)",
            "Auto-Editor (tight vertical pacing)",
            "Remotion Captions (free <=3 users)",
        ],
        "playbooks": [
            "playbooks/short-form-vertical/short-form-video.md",
            "playbooks/short-form-vertical/caption-animation.md",
            "playbooks/kinetic-typography/kinetic-typography.md",
            "playbooks/motion-design/motion-art-direction.md",
            "playbooks/motion-design/shot-composition.md",
            "playbooks/motion-design/beat-sync-editing.md",
            "playbooks/hyperframes-engine/motion-doctrine.md",
            "playbooks/hyperframes-engine/captions-overlay.md",
            "playbooks/design-craft/composition-design-review.md",
            "playbooks/reference-remake/reference-video-production.md",
        ],
        "tools_sequence": [
            "python tools/asset_gate.py <assets_dir> --min-width 1080",
            "python tools/preview_frames.py --images-dir <assets_dir> <preview_dir>",
            "python tools/footage_sync.py transcribe <vo.wav> <out_dir> --language tr",
            "python engine/subtitle-kit/make_ass.py <out_dir>/words.json <out_dir>/kinetic.ass --aspect 9:16",
            "python tools/audio_master.py --voice <vo.wav> --music <bgm.mp3> --sfx-plan <sfx.json> --out <master.wav>",
            "python tools/critic_pack.py <final_9x16.mp4> <critic_dir>",
        ],
        "risks": [
            "Hook visually within the first 0.5 seconds using high-craft layered visuals, not empty text-on-solid-color slides.",
            "Keep vertical pacing tight while maintaining clear visual hierarchy and safe-zone margins.",
        ],
    },
    "talking-head-broll": {
        "label": "Talking-Head Commentary / Podcast / News + Timed B-Roll & Lower Thirds",
        "primary_engines": ["Auto-Editor + FFmpeg", "HyperFrames (transparent alpha lower thirds & B-roll cutaways)"],
        "optional_engines": ["OpenTimelineIO / Resolve FCPXML export", "Pedalboard voice cleanup"],
        "playbooks": [
            "playbooks/b-roll-talking-head/talking-head-b-roll.md",
            "playbooks/b-roll-talking-head/video-use-editing-craft.md",
            "playbooks/lower-thirds/lower-thirds.md",
            "playbooks/motion-design/beat-sync-editing.md",
            "playbooks/hyperframes-engine/media-use.md",
        ],
        "tools_sequence": [
            "python tools/footage_sync.py transcribe <raw_cam.mp4> <out_dir> --language tr",
            "python tools/pack_transcripts.py <out_dir>/words.json -o <out_dir>/takes_packed.md",
            "python tools/footage_sync.py rough-cut <raw_cam.mp4> <exports/cut.fcpxml> --export resolve --margin 0.18s",
            "python tools/cut_boundary_check.py <exports/draft.mp4> <preview/cuts>",
            "python tools/audio_master.py --voice <cam_audio.wav> --polish --music <bgm.mp3> --out <master.wav>",
            "python tools/critic_pack.py <final.mp4> <critic_dir>",
        ],
        "risks": [
            "Approve semantic/content cuts with the user before deleting sentences.",
            "Keep B-roll tightly relevant to the exact words spoken; avoid random generic stock footage.",
        ],
    },
    "pixel-art": {
        "label": "HD-2D Pixel-Art Video / 16-Bit & Retro Sprite Animation (1:1, 9:16, 16:9)",
        "primary_engines": [
            "Pixel-Kit (engine/pixel-kit/starter_scene.html — Integer Pixel Grid + WebGL2 GLSL ES 3.0 HDR Bloom & Bayer Dither)",
            "WebCodecs GPU Renderer (tools/render_webcodecs.mjs --file-url)",
            "FFmpeg Master Assembly",
        ],
        "optional_engines": [
            "Pixel sprite sheets / quantized transparent PNG layers on pxCanvas",
            "Playwright offline capture (tools/.runtime/motion-tools)",
        ],
        "playbooks": [
            "playbooks/pixel-art/pixel-art-video.md",
            "playbooks/motion-design/shot-composition.md",
            "playbooks/design-craft/better-colors.md",
            "playbooks/design-craft/better-typography.md",
        ],
        "tools_sequence": [
            "Copy engine/pixel-kit/starter_scene.html to projects/<slug>/index.html and build topic-specific pixel choreography",
            "node tools/render_webcodecs.mjs --html projects/<slug>/index.html --out projects/<slug>/silent.mp4 --sheet projects/<slug>/sheet.png --fps 30 --duration 10.0 --width <W> --height <H> --bitrate 8000000 --file-url",
            "python tools/audio_master.py --voice <premix.wav> --target-lufs -14.0 --target-tp -1.5 --out <master_48k.wav>",
            "python tools/critic_pack.py <final.mp4> <critic_dir>",
        ],
        "risks": [
            "Keep integer pixel scaling (PS=4, imageSmoothingEnabled=false) before WebGL2 post-processing; never stretch blurry canvases.",
            "Avoid binary slope shading on procedural hills/dunes (causes vertical seams); interpolate slope RGB smoothly.",
            "Clip eclipse/shadow overlays to their target shape and keep additive flares tight so pixel silhouettes stay readable.",
            "Do not install heavy game engines (Godot/Unity/Blender) for pixel-art videos when Pixel-Kit + WebCodecs renders natively on GPU.",
        ],
    },
    "hybrid": {
        "label": "Hybrid Multi-Technique Video (Combine Engines Scene-by-Scene; 16:9 or 9:16)",
        "primary_engines": ["FFmpeg Master Assembly", "HyperFrames + Motion-Kit", "Select per scene: Archives / Verified Media / Charts / 2D Illustration / Manim / Map / Screen Recording"],
        "optional_engines": [
            "Motionsmith (if installed locally; supports 16:9 and 9:16)",
            "rembg (u2net CPU ONNX transparent cutouts)",
            "OpenTimelineIO / FCPXML",
            "Remotion",
            "Motion Canvas",
            "OpenFilm",
        ],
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
            "python tools/audio_master.py --voice <vo.wav> --music <bgm.mp3> --sfx-plan <sfx.json> --out <master.wav>",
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
            "- `audio/` — Seslendirme (kendi sesin veya tools/tts_natural.py), müzik, gerçek SFX ve master ses",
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


def resolve_route(genre: str, aspect: str) -> dict:
    base = ROUTES[genre]
    addon = ASPECT_ADDONS.get(aspect, {})
    aspect_playbooks = addon.get("playbooks", [])
    if genre == "motion-showreel":
        aspect_playbooks = [
            item for item in aspect_playbooks if not item.endswith("/caption-animation.md")
        ]
    playbooks = list(dict.fromkeys(base["playbooks"] + aspect_playbooks))
    risks = list(dict.fromkeys(base["risks"] + addon.get("risks", []) + UNIVERSAL_RISKS))
    return {
        **base,
        "primary_engines": (["GiveMotion (feature=givemotion, HTML motion)"] if genre in {
            "motion-showreel", "shorts-kinetic", "storytelling-2d", "explainer-diagram", "hybrid", "data-chart"
        } else []) + base["primary_engines"],
        "playbooks": playbooks,
        "risks": risks,
    }


def parse_genre(value: str) -> str:
    if value in ROUTES:
        return value
    form = unicodedata.normalize("NFKD", value.casefold().replace("ı", "i"))
    plain = "".join(c if c.isalnum() else " " for c in form if not unicodedata.combining(c))
    words = set(plain.split())
    if "showreel" in words or words in ({"kinetik", "marka", "filmi"}, {"motion", "design", "marka", "filmi"}):
        return "motion-showreel"
    if words & {"pixel", "piksel", "pixelart", "hd2d", "16bit", "8bit", "sprite", "retro"}:
        return "pixel-art"
    raise argparse.ArgumentTypeError(f"Unknown category {value!r}. Use --list for supported categories.")


def learning_route(genre, brand, aspect, channel=None, language=None, domain=None):
    """Read the shared approved index; no agent/model or network call."""
    context = {"genre": genre, "brand": brand, "aspect": aspect}
    context.update({k: v for k, v in {"channel": channel, "language": language, "domain": domain}.items() if v is not None})
    try:
        run = subprocess.run(["node", os.path.join(ROOT, "tools", "learning.cjs"), "route",
                              "--context-json", json.dumps(context, ensure_ascii=True)],
                             cwd=ROOT, capture_output=True, text=True, encoding="utf-8", timeout=15)
        if run.returncode != 0:
            return {"error": run.stderr.strip() or "Learning resolver exited " + str(run.returncode)}
        return json.loads(run.stdout)
    except (OSError, subprocess.SubprocessError, ValueError) as exc:
        return {"error": str(exc)}


def main() -> None:
    p = argparse.ArgumentParser(description="Route a GenStudio video project to the right engines, playbooks, and tools.")
    p.add_argument("--list", action="store_true", help="List all supported video genres.")
    p.add_argument("--genre", type=parse_genre, choices=list(ROUTES.keys()), default="hybrid",
                   help="Video genre or showreel category label.")
    p.add_argument("--brand", default="_template", help="Brand profile folder under brands/.")
    p.add_argument("--aspect", choices=["16:9", "9:16", "1:1", "4:5"])
    p.add_argument("--channel", help="Confirmed brand channel ID")
    p.add_argument("--language", help="Confirmed language ID (none for silent)")
    p.add_argument("--domain", help="Confirmed topic domain ID")
    p.add_argument("--title", default="Yeni Video Projesi")
    p.add_argument("--scaffold-dir", default="", help="Optional Google Drive or local project folder to scaffold.")
    p.add_argument("--json", action="store_true", help="Print JSON output.")
    args = p.parse_args()
    args.aspect = args.aspect or ("9:16" if args.genre == "motion-showreel" else "16:9")

    if args.list:
        for k, v in ROUTES.items():
            print(f"  {k:22} -> {v['label']}")
        return

    route = resolve_route(args.genre, args.aspect)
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
        "selection_note": "Advisory candidates, not restrictions. Choose among all installed/native/MCP/CLI tools; verify capability, cost, and output. Do not install or rebuild a tool merely to match this list.",
        "target_frame": {"16:9": [1920,1080], "9:16": [1080,1920], "1:1": [1080,1080], "4:5": [1080,1350]}[args.aspect],
        "playbooks_to_read": existing_playbooks,
        "missing_playbooks": [pb for pb in route["playbooks"] if pb not in existing_playbooks],
        "capability_inventory": "node tools/capabilities.cjs --query <task> (run from GenStudio root; inspect actual local tools and skills before choosing)",
        "narration_script": ".agents/skills/genstudio-script/SKILL.md (seslendirme metni varsa önce bu yol; brands/<marka>/anlatim-ornekleri.md)",
        "tools_sequence": route["tools_sequence"],
        "risks": route["risks"],
        "learning": learning_route(args.genre, args.brand, args.aspect, args.channel, args.language, args.domain),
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
    print("\nYerel yetenekleri doğrula: " + result["capability_inventory"])
    if result["missing_playbooks"]:
        print("Eksik uzmanlık kılavuzları: " + ", ".join(result["missing_playbooks"]))
    if result["learning"].get("stages") or result["learning"].get("error"):
        print("\nOnaylı öğrenme seçimi: " + json.dumps(result["learning"], ensure_ascii=False))
    print("\nMotor seçimi: " + result["selection_note"])
    print("\nÖnerilen Ana Motorlar:")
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
