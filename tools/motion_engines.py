"""Native FT-Motion render/score, ReelForge GPU shader and HyperFrames operators for GenStudio."""
from __future__ import annotations

import argparse
from functools import lru_cache
import json
import math
import os
from pathlib import Path
import re
import shutil
import subprocess
import sys
import tempfile
import wave

ROOT = Path(__file__).resolve().parents[1]
FT = ROOT / "engine/ft-motion"
RF = ROOT / "engine/reelforge-gpu"
RF_DEPS = ROOT / "tools/.runtime/reelforge-gpu"
HF_PACKAGE = ROOT / ".genstudio/showreel-tools/node_modules/hyperframes"
HF_CLI = HF_PACKAGE / "bin/hyperframes.mjs"


def require(condition, message):
    if not condition:
        raise ValueError(message)


def finite(value, low, high, name):
    require(type(value) in (int, float) and math.isfinite(value) and low <= value <= high,
            f"Invalid {name}: expected {low}..{high}")
    return value


def fields(spec, allowed):
    require(isinstance(spec, dict) and not (set(spec) - set(allowed)), "Unknown motion input field")


def local(root, path):
    p = (root / path).resolve()
    require(p.is_relative_to(root) and p.is_file(), f"Project-local file required: {path}")
    return p


def environment():
    # Browser and shader subprocesses require no API credentials.
    names = {"PATH", "HOME", "USERPROFILE", "LOCALAPPDATA", "APPDATA", "SYSTEMROOT", "WINDIR",
             "TEMP", "TMP", "TMPDIR", "LANG", "LC_ALL", "LD_LIBRARY_PATH", "XDG_CACHE_HOME",
             "CHROME_PATH", "GIVEMOTION_CHROME", "PROGRAMFILES", "PROGRAMFILES(X86)", "PATHEXT",
             "DISPLAY", "WAYLAND_DISPLAY", "XAUTHORITY", "SHIM_MCCOMPAT"}
    return {k: v for k, v in os.environ.items() if k.upper() in names}


def chrome():
    paths = [os.getenv("CHROME_PATH"), os.getenv("GIVEMOTION_CHROME")]
    paths += [shutil.which(x) for x in ("google-chrome", "chromium", "chromium-browser", "msedge")]
    for directory in ("PROGRAMFILES", "PROGRAMFILES(X86)", "LOCALAPPDATA"):
        if os.getenv(directory):
            for app in ("Google/Chrome", "Microsoft/Edge"):
                name = "chrome.exe" if app.startswith("Google") else "msedge.exe"
                paths.append(str(Path(os.environ[directory]) / app / "Application" / name))
    paths.append("/Applications/Google Chrome.app/Contents/MacOS/Google Chrome")
    return next((p for p in paths if p and Path(p).is_file()), None)


def rf_environment():
    env = environment()
    env["PYTHONPATH"] = os.pathsep.join(map(str, (RF_DEPS, RF)))
    env["OPENBLAS_NUM_THREADS"] = "1"
    if os.name == "nt" and shutil.which("nvidia-smi"):
        env.setdefault("SHIM_MCCOMPAT", "0x800000001")
    return env


@lru_cache(maxsize=None)
def ready(engine):
    if not all(shutil.which(x) for x in ("ffmpeg", "ffprobe")):
        return False
    if engine in ("ft-motion", "hyperframes"):
        if os.getenv("GENSTUDIO_MANAGED_WORKSPACE") and getattr(os, "getuid", lambda: 1)() == 0:
            return False
        dependency = FT / "node_modules/puppeteer-core/package.json" if engine == "ft-motion" else HF_CLI
        return bool(shutil.which("node") and chrome() and dependency.is_file())
    if engine == "ft-score":
        import importlib.util
        from importlib.machinery import PathFinder
        return (FT / "audio/ftsynth.py").is_file() and all(
            importlib.util.find_spec(x) or PathFinder.find_spec(x,[str(RF_DEPS)]) for x in ("numpy", "scipy"))
    if engine == "reelforge-gpu":
        try:
            return subprocess.run([sys.executable, "-c", "from reelforge.core import create_context; c,_=create_context(); c.release()"],
                                  env=rf_environment(), capture_output=True, timeout=30).returncode == 0
        except (OSError, subprocess.TimeoutExpired):
            return False
    return False


def settings(spec):
    subframes = spec.get("subframes", 4)
    require(type(subframes) is int, "subframes must be an integer")
    return (finite(spec.get("bpm", 120), 20, 400, "BPM"),
            int(finite(subframes, 1, 16, "subframes")),
            finite(spec.get("shutter", 0.6), 0, 1, "shutter"))


def validate_video(path, width, height, fps, duration):
    info = json.loads(subprocess.check_output(["ffprobe", "-v", "error", "-show_streams", "-show_format", "-of", "json", str(path)]))
    v = next((s for s in info["streams"] if s["codec_type"] == "video"), {})
    expected = round(duration * fps)
    require((v.get("width"), v.get("height"), int(v.get("nb_frames", 0))) == (width, height, expected),
            "Renderer returned incorrect dimensions or frame count")
    from fractions import Fraction
    require(Fraction(v["r_frame_rate"]) == fps and not any(s["codec_type"] == "audio" for s in info["streams"]),
            "Wrong frame rate or unexpected scene audio")


def render_ft(project, spec, output, width, height, fps, duration):
    fields(spec, ("scene", "bpm", "subframes", "shutter", "fonts", "assets", "language"))
    scene = spec.get("scene")
    require(isinstance(scene, str) and scene.strip() and len(scene) <= 250_000, "FT scene module required")
    # Check the actual generated module, not the JSON container.
    bpm, subframes, shutter = settings(spec)
    fonts = spec.get("fonts", {})
    fields(fonts, ("css", "preload", "sample"))
    css = fonts.get("css", [])
    require(isinstance(css, list) and all(isinstance(x, str) and re.fullmatch(r"@fontsource/[a-z0-9-]+/[a-z0-9-]+\.css", x) for x in css),
            "Use pinned @fontsource CSS; local scene fonts can be loaded in setup")
    require(all((FT / "node_modules" / x).is_file() for x in css), "Font dependency missing")
    assets = spec.get("assets", [])
    require(isinstance(assets, list) and all(isinstance(x, str) and x.startswith("assets/") for x in assets), "Assets must be project assets")
    with tempfile.TemporaryDirectory(prefix="ft-", dir=output.parent) as folder:
        stage = Path(folder)
        shutil.copyfile(FT / "ft.mjs", stage / "ft.mjs")
        shutil.copyfile(FT / "package.json", stage / "package.json")
        shutil.copytree(FT / "engine", stage / "engine")
        # The native server serves only this isolated root. The junction exposes only
        # installed package files and is unlinked before temporary directory cleanup.
        modules = stage / "node_modules"
        subprocess.run(["node", "-e", "require('fs').symlinkSync(process.argv[1],process.argv[2],process.platform==='win32'?'junction':'dir')",
                        str(FT / "node_modules"), str(modules)], check=True)
        try:
            scene_dir = stage / "examples/scene"
            scene_dir.mkdir(parents=True)
            (scene_dir / "scene.js").write_text(scene, encoding="utf8")
            for name in assets:
                src = local(project, name)
                dst = scene_dir / name
                require(dst.resolve().is_relative_to(scene_dir), "Invalid asset path")
                dst.parent.mkdir(parents=True, exist_ok=True)
                shutil.copyfile(src, dst)
            config = dict(name="scene", width=width, height=height, fps=fps, duration=duration,
                          bpm=bpm, subframes=subframes, shutter=shutter, fonts=fonts, lang=spec.get("language", "tr"))
            (scene_dir / "project.json").write_text(json.dumps(config), encoding="utf8")
            subprocess.run([sys.executable, str(ROOT / "tools/motion_check.py"), str(scene_dir / "scene.js")], check=True)
            env = environment()
            env["CHROME_PATH"] = chrome()
            env["GENSTUDIO_FT_LOCAL"] = "1"
            video = stage / "result.mp4"
            subprocess.run(["node", str(stage / "ft.mjs"), "render", "examples/scene", "--out", str(video)],
                           cwd=stage, env=env, check=True)
            validate_video(video, width, height, fps, duration)
            os.replace(video, output)
        finally:
            # Windows junctions are directories; unlink them without traversing.
            if os.name == "nt":
                os.rmdir(modules)
            else:
                modules.unlink()


def render_hyperframes(project, source, output, width, height, fps, duration):
    require(source.name == "index.html", "HyperFrames source must be the scene index.html")
    file_types = {".html", ".js", ".mjs", ".css", ".json", ".png", ".jpg", ".jpeg", ".webp", ".svg",
                  ".woff", ".woff2", ".ttf", ".otf", ".mp4", ".mov", ".webm", ".avif", ".gif"}
    with tempfile.TemporaryDirectory(prefix="hf-", dir=output.parent) as folder:
        stage = Path(folder) / "composition"
        stage.mkdir()
        def copy_tree(base, target):
            if not base.is_dir() or base.is_symlink():
                return
            for item in base.iterdir():
                if item.is_symlink() or item.name.startswith("."):
                    continue
                dst = target / item.name
                if item.is_dir():
                    copy_tree(item, dst)
                elif item.suffix.lower() in file_types:
                    if item.suffix.lower() in (".html", ".css", ".js", ".mjs"):
                        body = item.read_text(encoding="utf8")
                        if item.suffix.lower() == ".html":
                            require(not re.search(r"<audio\b|data-has-audio\s*=\s*['\"]true", body, re.I), "GenStudio owns scene audio")
                        require(not re.search(r"(?:src|href)\s*=\s*['\"](?:https?:)?//|url\(\s*['\"]?(?:https?:)?//", body, re.I),
                                "HyperFrames scene assets must be local")
                    dst.parent.mkdir(parents=True, exist_ok=True)
                    shutil.copyfile(item, dst)
        # Only the composition and its local scene folders are exposed to the browser.
        copy_tree(project / "assets", stage / "assets")
        copy_tree(source.parent / "assets", stage / "assets")
        copy_tree(source.parent / "compositions", stage / "compositions")
        body = source.read_text(encoding="utf8")
        require(not re.search(r"<audio\b|data-has-audio\s*=\s*['\"]true|(?:src|href)\s*=\s*['\"](?:https?:)?//", body, re.I),
                "HyperFrames scene must be silent and use local assets")
        (stage / "index.html").write_text(body, encoding="utf8")
        gsap = ROOT / "node_modules/gsap/dist/gsap.min.js"
        if gsap.is_file():
            vendor = stage / "assets/vendor"
            vendor.mkdir(parents=True, exist_ok=True)
            shutil.copyfile(gsap, vendor / "gsap.min.js")
        env = environment()
        env.update(HYPERFRAMES_NO_TELEMETRY="1", HYPERFRAMES_NO_WARM_CHECK="1", HYPERFRAMES_BROWSER_PATH=chrome())
        report = subprocess.run(["node", str(HF_CLI), "check", "--json"], cwd=stage, env=env,
                                capture_output=True, text=True, encoding="utf8", errors="replace", timeout=240)
        require(report.returncode == 0, "HyperFrames native check failed: " + report.stderr[-400:])
        result = json.loads(report.stdout)
        require(result.get("ok") and not result.get("browserSkipped"), "HyperFrames browser check did not pass")
        print("HyperFrames check: " + json.dumps({k:v.get("warningCount",0) for k,v in result.items()
                                                if isinstance(v,dict) and "warningCount" in v}))
        video = Path(folder) / "scene.mp4"
        subprocess.run(["node", str(HF_CLI), "render", "--fps", str(fps), "--quality", "looks", "--workers", "2",
                        "--output", str(video)], cwd=stage, env=env, check=True)
        validate_video(video, width, height, fps, duration)
        os.replace(video, output)


def gpu_project(spec, output_dir, width, height, fps, duration):
    from reelforge import Project, Scene, clamp01, ease_out_cubic
    from reelforge import draw
    draw.CACHE = str(output_dir / "glyph-cache")
    draw.CHARSET += "ÇçĞğİıÖöŞşÜü"
    fields(spec, ("shader", "uniforms", "bpm", "subframes", "shutter", "post", "text", "cuts"))
    shader = spec.get("shader")
    require(isinstance(shader, str) and 0 < len(shader) <= 100_000, "GLSL fragment body required")
    bpm, subframes, shutter = settings(spec)
    uniforms = spec.get("uniforms", {})
    require(isinstance(uniforms, dict) and all(re.fullmatch(r"u[A-Z][A-Za-z0-9]*", key) for key in uniforms), "Invalid uniform")
    require(not set(uniforms) & {"uTime", "uGlobal", "uBeat", "uResolution", "uKick", "uSnare"}, "Engine clock uniforms are reserved")
    for k, value in list(uniforms.items()):
        if isinstance(value, list):
            require(2 <= len(value) <= 4, "GLSL uniform vector length")
            uniforms[k] = tuple(finite(x, -10000, 10000, k) for x in value)
        else:
            finite(value, -10000, 10000, k)
    post = spec.get("post", {})
    fields(post, ("bloom", "threshold", "exposure", "ca", "vignette", "grain", "sat", "contrast", "radius"))
    for k, v in post.items():
        finite(v, 0, 10, k)
    texts = spec.get("text", [])
    require(isinstance(texts, list) and len(texts) <= 50, "Invalid text layers")
    for layer in texts:
        fields(layer, ("value", "font", "size", "x", "y", "color", "start", "end", "rise", "enter", "tracking"))
        require(isinstance(layer.get("value"), str) and 0 < len(layer["value"]) <= 200, "Invalid glyph text")
        require(all(c in draw.CHARSET for c in layer["value"]), "Glyph outside ReelForge atlas")
        require(layer.get("font", "display") in draw.BUILTIN_FONTS, "Unsupported GPU font")
        color = layer.get("color", [1, 1, 1])
        require(isinstance(color, list) and len(color) == 3, "GPU color must be linear RGB")
        for v in color:
            finite(v, 0, 10, "color")
        start = finite(layer.get("start", 0), 0, duration, "text start")
        end = finite(layer.get("end", duration), 0, duration, "text end")
        require(end > start, "Invalid text interval")
        for key, low, high, default in (("size", .005, .75, .12), ("x", -2, 2, 0), ("y", -1, 1, 0),
                                        ("rise", -1, 1, 0.08), ("enter", .001, duration, min(.3, duration)), ("tracking", -.2, 1, .03)):
            finite(layer.get(key, default), low, high, key)
    cuts = spec.get("cuts", [])
    require(isinstance(cuts, list), "Cuts must be seconds")
    for cut in cuts:
        finite(cut, 0, duration, "cut")

    class ShaderScene(Scene):
        def render(self, eng, t, fb):
            eng.fs(shader, fb, uniforms, clear=(0, 0, 0, 1))
            for layer in texts:
                if not layer.get("start", 0) <= t < layer.get("end", duration):
                    continue
                p = ease_out_cubic(clamp01((t - layer.get("start", 0)) / layer.get("enter", min(.3, duration))))
                font, text = layer.get("font", "display"), layer["value"]
                tracking = layer.get("tracking", .03)
                size = eng.text.fit(text, font, layer.get("size", .12), eng.aspect * .9, tracking=tracking)
                eng.text.put(text, font, size, fb, x=layer.get("x", 0), y=layer.get("y", 0) - (1-p)*layer.get("rise", .08),
                             color=(*layer.get("color", [1, 1, 1]), p), tracking=tracking)

    scene = ShaderScene()
    scene.cuts = cuts
    # Scene clips need clean handoffs. GenStudio controls any final fade.
    project = Project("scene", size=(width, height), fps=fps, duration=duration, bpm=bpm,
                      subframes=subframes, shutter=shutter, post=post, out_dir=str(output_dir), loop=True)
    project.add(scene, 0, duration)
    return project


def render_gpu(spec, output, width, height, fps, duration):
    sys.path[:0] = [str(RF_DEPS), str(RF)]
    with tempfile.TemporaryDirectory(prefix="rf-", dir=output.parent) as folder:
        stage = Path(folder)
        project = gpu_project(spec, stage, width, height, fps, duration)
        # Native still/check pass compiles the shader and exposes luminance/hold issues.
        from types import SimpleNamespace
        project.cmd_check(SimpleNamespace(every=max(.25, duration / 12)))
        video = stage / "scene.mp4"
        # Native _encode implements temporal accumulation and FFmpeg output.
        project._encode(str(video), 0, duration, 1.0, fps, project.subframes, "high", audio=False)
        validate_video(video, width, height, fps, duration)
        os.replace(video, output)


def render_score(spec, output, duration):
    fields(spec, ("bpm", "seed", "events", "fade_out"))
    bpm = finite(spec.get("bpm", 120), 20, 400, "BPM")
    seed = int(finite(spec.get("seed", 7), 0, 2**32-1, "seed"))
    events = spec.get("events")
    require(isinstance(events, list) and 0 < len(events) <= 10000, "Score events required")
    require(.25 <= duration <= 600, "Score duration must be 0.25–600 seconds")
    sys.path[:0] = [str(FT / "audio"),str(RF_DEPS)]
    import ftsynth as synth
    synth.seed(seed)
    with tempfile.TemporaryDirectory(prefix="score-", dir=output.parent) as folder:
        wav = Path(folder) / "score.wav"
        mix = synth.Mix(duration, bpm, out=wav)
        for ev in events:
            fields(ev, ("beat", "kind", "gain", "note", "notes", "length", "pan"))
            t = finite(ev.get("beat"), 0, duration * bpm / 60, "beat") * 60 / bpm
            require(t < duration, "Score event begins beyond ending")
            gain = finite(ev.get("gain", .5), 0, 1, "gain")
            note = finite(ev.get("note", 48), 12, 112, "MIDI note")
            pan = finite(ev.get("pan", 0), -1, 1, "pan")
            length = finite(ev.get("length", .5), .03, 16, "note length") * 60 / bpm
            kind = ev.get("kind")
            if kind == "kick":
                mix.kick(t, gain)
            elif kind == "bass":
                mix.bass(t, note, gain, dec=length)
            elif kind == "pad":
                notes = ev.get("notes")
                require(isinstance(notes, list) and 0 < len(notes) <= 12, "Pad MIDI notes required")
                mix.pad(t, [finite(n, 12, 112, "MIDI note") for n in notes], length, gain=gain)
            elif kind in ("snare", "hat"):
                signal = getattr(synth, kind)()
                mix.add(t, signal, gain, pan)
            elif kind in ("pluck", "bell"):
                mix.add(t, getattr(synth, kind)(synth.midi(note), dec=length), gain, pan)
            else:
                raise ValueError("Only electronic score instruments are supported")
        mix.render(peak=.75, fade_out=finite(spec.get("fade_out", min(.15, duration / 2)), 0, duration, "fade out"))
        with wave.open(str(wav), "rb") as f:
            require(f.getframerate() == 48000 and f.getnchannels() == 2 and abs(f.getnframes() - duration*48000) <= 1,
                    "Wrong score audio format or length")
        os.replace(wav, output)


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("--engine", required=True, choices=("ft-motion", "reelforge-gpu", "ft-score", "hyperframes"))
    p.add_argument("--project", required=True)
    p.add_argument("--source", required=True)
    p.add_argument("--out", required=True)
    p.add_argument("--duration", type=float, required=True)
    p.add_argument("--width", type=int, default=1920)
    p.add_argument("--height", type=int, default=1080)
    p.add_argument("--fps", type=int, default=30)
    args = p.parse_args()
    root = Path(args.project).resolve()
    src = local(root, args.source)
    out = (root / args.out).resolve()
    require(out.is_relative_to(root) and out.suffix == (".wav" if args.engine == "ft-score" else ".mp4"), "Project output path required")
    require(src.suffix == (".html" if args.engine == "hyperframes" else ".json") and src.stat().st_size <= 512_000,
            "Motion input format or size invalid")
    require(0 < args.duration <= 14400 and 1 <= args.fps <= 120 and round(args.duration * args.fps) > 0,
            "Invalid clip timing")
    out.parent.mkdir(parents=True, exist_ok=True)
    if args.engine == "hyperframes":
        require(ready(args.engine), "HyperFrames unavailable; use setup --with-showreel")
        render_hyperframes(root, src, out, args.width, args.height, args.fps, args.duration)
        return
    spec = json.loads(src.read_text(encoding="utf8"))
    if args.engine == "ft-score":
        render_score(spec, out, args.duration)
    elif args.engine == "ft-motion":
        require(ready(args.engine), "FT-Motion dependencies unavailable; run setup --with-motion-engines")
        render_ft(root, spec, out, args.width, args.height, args.fps, args.duration)
    else:
        os.environ.update(rf_environment())
        render_gpu(spec, out, args.width, args.height, args.fps, args.duration)
    print(json.dumps({"ok": True, "engine": args.engine, "output": str(out)}))


if __name__ == "__main__":
    try:
        main()
    except (ValueError, OSError, RuntimeError, subprocess.SubprocessError) as exc:
        print(json.dumps({"problems":[str(exc)]}, ensure_ascii=False))
        sys.exit(1)
