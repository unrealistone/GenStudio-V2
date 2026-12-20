# GenStudio Pixel-Kit (HD-2D WebGL2 Pixel-Art Engine)

Zero-install, deterministic GPU pixel-art video kit built on HTML5 Canvas (`imageSmoothingEnabled = false`) + WebGL2 GLSL ES 3.0 post-processing (HDR Bloom, Bayer 4×4 dithering, atmospheric shimmer, vignette) rendered via `tools/render_webcodecs.mjs`.

## Quick Start

1. Copy `engine/pixel-kit/starter_scene.html` into your project folder (e.g., `projects/<slug>/index.html`).
2. Set `W`, `H`, `PS` (`4` gives `270×270` for `1:1`, `270×480` for `9:16`, `480×270` for `16:9`), and `DURATION`.
3. Implement your topic-specific pixel-art scene inside `renderFrame(tSec)`.
4. Render directly on local GPU with zero server needed:
   ```bash
   node tools/render_webcodecs.mjs --html "projects/<slug>/index.html" --out "projects/<slug>/silent.mp4" --sheet "projects/<slug>/sheet.png" --fps 30 --duration 10.0 --width 1080 --height 1080 --bitrate 8000000 --file-url
   ```
5. Master real commercial-safe audio with `tools/audio_master.py`, mux with FFmpeg, and audit with `python tools/critic_pack.py`.

See `playbooks/pixel-art/pixel-art-video.md` and `.agents/skills/genstudio-pixel/SKILL.md` for full craft rules and quality gates.
