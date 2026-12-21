# FT-Motion — 2D, procedural 3D and original electronic score

Native Canvas animation, morph, Bézier graphs, spatial patterns, offline audio synthesis and subframe motion blur. Upstream [imserhatdemir/ft-motion](https://github.com/imserhatdemir/ft-motion), MIT license. The engine, DSP and locked Node dependencies come from the research-tested 0.1.0 version. Original core/recipe/three.js blob IDs are b2051ccdabfba020f8a6c62725d9f850a0bc01d8, faa54e109c6c2e1c6efea789e3067c32ec7c225a and 8ed8ad256f4147d1681c8247a1c5af04ced60e2c. The CLI adds local-only browser request interception and FFmpeg status checking for GenStudio.

## Setup and production

`python tools/setup_env.py --with-motion-engines --skip-pip --skip-npm` installs the optional lockfile dependencies. Chrome/Chromium, Node, FFmpeg and ffprobe must exist. Catalog reports the actual dependency availability. For FT score NumPy and SciPy are also required.

Visual part request:

```json
{"id":"shape","operation":"render","feature":"ft-motion","source":"scenes/shape.json","output":"scenes/shape.mp4","duration":2,"fps":60}
```

The creative visual artifact is JSON. Its scene field is a complete ES module passed to the native FT renderer. The engine uses `draw(ctx,t,api)` and optional `setup(api)` / `post(ctx,t,api)`. All three must produce deterministic rendering when seeking arbitrary t. Use the actual dimensions and phase supplied by api. Imports can refer to `/engine/core.js`, `/engine/fx.js`, `/engine/recipes.js`, `/engine/three.js`. Asset paths listed in assets are project-local paths beginning with assets/; load them relative to `/examples/scene/` in the isolated browser. Native pinned Fontsource families can be loaded through fonts.css/preload. Local fonts can be loaded in setup with FontFace from listed assets. No remote URLs are necessary.

```json
{
  "scene": "import {spring} from '/engine/core.js'; export default {draw(ctx,t,api){ctx.fillStyle='#101418';ctx.fillRect(0,0,api.W,api.H);ctx.fillStyle='#f4e8d7';ctx.beginPath();ctx.arc(api.W/2,api.H/2,api.H*.2*spring(t),0,Math.PI*2);ctx.fill();}};",
  "bpm": 128,
  "subframes": 4,
  "shutter": 0.6,
  "fonts": {"css":["@fontsource/barlow-condensed/800.css"],"preload":["800 40px 'Barlow Condensed'"]},
  "assets": []
}
```

GenStudio's operation fixes width/height, fps and duration. The native engine renders exactly that frame count, without muxing sound. Choose shutter and subframes for the scene's movement. No need to render again in another motion engine.

## Original music

```json
{"id":"score","operation":"score","feature":"ft-score","source":"audio/score.json","output":"audio/score.wav","duration":2}
```

The creative audio artifact is a JSON electronic score:

```json
{"bpm":120,"seed":7,"events":[{"beat":0,"kind":"kick","gain":0.8},{"beat":0,"kind":"bass","note":36},{"beat":0.5,"kind":"hat","gain":0.16},{"beat":1,"kind":"snare","gain":0.5},{"beat":2,"kind":"pluck","note":60,"length":0.5},{"beat":3,"kind":"bell","note":84,"length":0.25}]}
```

Supported kinds kick, bass, snare, hat, pluck, pad and bell. Beat is absolute and can be fractional; lengths are beats, note/notes are MIDI pitches and gain/pan are optional. Pads accept notes. FT's native DSP implements the synthesis and mixing. Result is a stereo 48kHz WAV musical source, which the existing audio operation masters and mixes with approved real sounds. This operator does not synthesize realistic Foley or ambient sound.

For the common motion/score time contract and visual QA see playbooks/motion-design/motion-reel-recipes.md.
