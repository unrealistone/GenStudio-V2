# HD-2D Pixel-Art Video Production Playbook

Zero-install, GPU-accelerated **HD-2D pixel-art video** craft guide for any topic (cinema teasers, history, games, sci-fi, products, explainers) across `1:1`, `9:16`, and `16:9`.

## 1. Core Architecture (Verified Pipeline)

Never download heavy game engines (Godot, Unity, Blender) just to make a pixel-art video, and never render blurry low-res canvases without nearest-neighbor scaling.

Use a **two-stage deterministic HTML5 + WebGL2 pipeline** rendered with `tools/render_webcodecs.mjs --file-url`:

1. **Stage 1 — Integer Pixel-Art Grid (`pxCanvas`, `imageSmoothingEnabled = false`)**
   - Draw the entire pixel-art world on an exact integer divisor of the output frame (`PS = 4` by default):
     - `1:1` (`1080×1080`) → `270×270` pixel grid
     - `9:16` (`1080×1920`) → `270×480` pixel grid
     - `16:9` (`1920×1080`) → `480×270` pixel grid
   - Upscale `pxCanvas` onto the full-resolution `srcCanvas` with `ctx.imageSmoothingEnabled = false` so every pixel edge stays razor-sharp.
   - Draw high-res overlays (subtle additive light flares, crisp title typography, fade-in/out) onto `srcCanvas` *after* the pixel upscale.
2. **Stage 2 — WebGL2 GLSL ES 3.0 Post-Processing (`glCanvas`)**
   - Upload `srcCanvas` to a WebGL2 texture and apply a single-pass fragment shader for the **HD-2D look**:
     - Multi-ring **HDR Bloom** on highlights (sun/moon corona, neon, embers, eyes, title glow)
     - Subtle **atmospheric shimmer** (heat-haze, underwater wave, or scanline drift—tuned to topic)
     - **Bayer 4×4 ordered dithering** (`~0.012–0.016`) to prevent gradient banding
     - **Cinematic vignette** framing the focal subject
3. **Deterministic GPU Render (`tools/render_webcodecs.mjs`)**
   - Expose `window.__gsCanvas = glCanvas`, `window.__gsSeek = (tSec) => renderFrame(tSec)`, and `window.__gsReady = Promise.resolve()`.
   - Render directly from local disk with `--file-url` (works offline/sandboxed, ~25–35 effective FPS on RTX 2060 → ~15s for a 10s 1080×1080 video):
     ```bash
     node tools/render_webcodecs.mjs --html "<scene>/index.html" --out "<scene>/silent.mp4" --sheet "<scene>/sheet.png" --fps 30 --duration 10.0 --width 1080 --height 1080 --bitrate 8000000 --file-url
     ```

## 2. Visual Craft Rules (Distilled From Real Audits)

- **Dithered Sky & Atmosphere:** Never use flat single-color fills or smooth CSS gradients for pixel skies. Use 7–9 palette stops with a 4×4 or 2×4 ordered dither transition between bands.
- **No Vertical Seam Artifacts on Terrain:** When shading procedurally generated hills, dunes, or mountains per column (`x`), NEVER switch abruptly between two colors with a binary threshold (`slope > 0 ? lit : shade`). Smoothly interpolate RGB across `slope` (`0..1`) and add a separate crest rim highlight.
- **Readable Pixel Silhouettes:** Avoid blocky square heads or flat sticks. Taper hoods, helmets, vehicles, and creatures by 1–2 pixel steps; add a 1px sunlit rim highlight along the light-facing edge.
- **Restrained Glows:** Keep additive radial flares tight (e.g., `12–16 px` radius at 1080p for glowing eyes or sparks) so bloom enhances the pixel silhouette instead of turning it into a washed-out neon blob.
- **Clipped Masks & Celestial Effects:** When animating an eclipse, spotlight, or shadow across an object, clip it (`px.save(); px.arc(...); px.clip(); ... px.restore()`) so the dark mask never bleeds over unrelated sky or background moons.
- **3-Act Micro-Story Pacing (for 8–15s clips):**
  - **Act 1 (0–30%):** Establish world, parallax depth, ambient life (birds/ships/clouds/snow), and foreground hero.
  - **Act 2 (30–68%):** Hero event or dramatic escalation (eruption, transformation, impact, reveal) with subtle camera shake (`5–8 px`) and particle burst.
  - **Act 3 (68–100%):** Camera tilt/drift into clean composition for title or closing beat; exit competing foreground actors cleanly before the final title holds.
- **Pixel-Art Sprites + Procedural Hybrid:** For complex recognizable characters/props where procedural pixel drawing isn't enough, layer pre-made transparent pixel sprite sheets or quantized/palette-mapped pixel art PNGs (`imageSmoothingEnabled = false`) onto `pxCanvas` alongside the WebGL2 lighting pass.

## 3. Audio Separation Rule

- Pixel-art visuals do **not** excuse weak audio. Never synthesize realistic impacts, explosions, or wind with raw sine/noise waveforms unless the user explicitly asks for 8-bit chiptune SFX.
- Use real commercial-safe SFX/music (or user-supplied audio) and master to `-14 LUFS / 48 kHz stereo` via `tools/audio_master.py`.
- Always disclose that audio balance requires a human ear-check.

## 4. Mandatory Verification Gate

Before delivering any pixel-art video:
1. Run `python tools/critic_pack.py <final.mp4> <critic_dir>`.
2. Confirm `warnings == []`, target resolution/FPS, `audio_sample_rate == 48000`, `integrated_lufs` near `-14`, `true_peak <= -1.0`.
3. Visually inspect `contact_sheet.png` and at least 2 full-res `keyframe_*.png` files via `read_file`. Fix silhouette, shading seam, clipping, or typography overlap issues and re-render before delivery.
