# ReelForge GPU — SDF, GLSL and procedural graphics

Native GPU motion engine, OpenGL 3.3, SDF glyph rendering, shader composition, temporal accumulation, post-processing and FFmpeg. Upstream [fahmid-juboraj/reelforge](https://github.com/fahmid-juboraj/reelforge), pinned source commit 532796dcc0fa12bd32809201ead371dc9a06727f. MIT license and each bundled font's SIL OFL notice are retained. This is the Python/ModernGL project, distinct from the HyperFrames choreography repository by gongnyang.

Optional setup: `python tools/setup_env.py --with-motion-engines --skip-pip --skip-npm`. Registry checks a real standalone GL context before offering this engine. Windows NVIDIA Optimus hint is applied before imports in the worker. The adapter extends the built-in glyph atlas with Turkish letters and creates each render's atlas in its isolated staging directory.

```json
{"id":"shader","operation":"render","feature":"reelforge-gpu","source":"scenes/shader.json","output":"scenes/shader.mp4","duration":2,"fps":60}
```

The creative visual artifact contains actual GLSL fragment source plus optional uniform values and text layers. Example:

```json
{
  "shader":"out vec4 o; void main(){vec2 p=P(); float d=length(p)-(.18+.04*sin(uTime*6.28)); float a=fill(d); o=vec4(mix(vec3(.025,.04,.08),vec3(.95,.22,.08),a),1.);}",
  "bpm":128,"subframes":4,"shutter":0.6,
  "post":{"bloom":0.0,"grain":0.0,"vignette":0.0,"ca":0.0},
  "text":[{"value":"DÖNÜŞÜM","font":"display","size":0.09,"y":-0.28,"start":0.2,"end":2,"color":[1,1,1]}],
  "cuts":[1]
}
```

`P()`, time and common uniforms, SDF fill and math helpers are provided by ReelForge. See [native API](reference/api.md) and [cookbook](reference/cookbook.md); custom GLSL source and uniform values are exposed. Text coordinates have origin at frame center, height=1. Built-in fonts display, sans, sans-light, mono, serif. Atlas includes ASCII, upstream symbols and Turkish letters. Other scripts require verified glyph support or a different renderer. The adapter supports text timing, rise and tracking, post settings, hard cuts and native shutter sampling. The clip has no automatic opening/closing fade or audio; both belong to GenStudio's timeline.

Native sampled check runs before the full encode, then exact dimensions, frame count and silent video stream are validated. Native check warnings are visible to the worker. A shader can produce deliberately dark or static states; review actual frames against the task intent.
