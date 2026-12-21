#!/usr/bin/env python3
"""GenStudio Autonomous Production & Quality Gate (Rules 3, 4, 7 enforcement).

Single prefix-matchable CLI:
  python tools/production_gate.py <project_dir> [--video <exports/final.mp4>] [--html <build/scene.html>]

Validates 4 mandatory non-skippable stages before final delivery:
  1. 01_story_radio.json        -> Rough cut / radio edit (hook, structure, pacing) [Rule 3]
     critic/script_pass.json    -> radio_cut_text passed tools/script_check.py --final (genstudio-script)
  2. 02_storyboard_engines.json -> Scene-by-scene engine/skill choice & real-source rule [Rule 4]
  3. Technical Gates            -> critic_pack (0 warnings, 1080+, 48kHz, -14 LUFS),
                                   voice noise floor (<= -65 dB p10),
                                   optional HTML text/glyph overflow & clipping check [Rule 7]
  4. 04_independent_critic.json -> Separate blind critic subagent verdict == PASS [Rule 7]

Exits 0 ONLY when all gates pass and writes critic/production_gate_pass.json.
Exits 1 with concrete machine-readable failure reasons for self-healing loops.
"""
import argparse
import math
import json
import os
import subprocess
import sys


ALLOWED_ENGINES = {
    "hyperframes", "motion-kit", "motion-doctrine", "motion-director",
    "threejs", "cinematic-3d-video", "blender", "manim", "map-kit",
    "maplibre", "remotion", "subtitle-kit", "ffmpeg-real-footage", "parallax-25d"
}


def load_json(path: str) -> tuple[dict | None, str | None]:
    if not os.path.isfile(path):
        return None, f"MISSING: {os.path.basename(path)}"
    try:
        with open(path, "r", encoding="utf-8") as f:
            return json.load(f), None
    except Exception as e:
        return None, f"INVALID_JSON ({os.path.basename(path)}): {e}"


def check_story(proj: str) -> list[str]:
    errs = []
    data, err = load_json(os.path.join(proj, "01_story_radio.json"))
    if err:
        return [err]
    for key in ("genre", "channel", "hook", "acts", "radio_cut_text"):
        if not data.get(key):
            errs.append(f"01_story_radio.json missing required field: {key}")
    acts = data.get("acts", [])
    if not isinstance(acts, list) or len(acts) < 3:
        errs.append("01_story_radio.json must define at least 3 structural acts (giriş/gelişme/sonuç).")
    return errs


def check_script(proj: str) -> list[str]:
    """Seslendirme metni, genstudio-script skill'inin kontrolünden geçmiş olmalı (script_check.py --final)."""
    story, err = load_json(os.path.join(proj, "01_story_radio.json"))
    if err:
        return []  # check_story zaten bildirir
    data, err = load_json(os.path.join(proj, "critic", "script_pass.json"))
    if err:
        return [f"SCRIPT_GATE: critic/script_pass.json yok; python tools/script_check.py {proj} --final çalıştır (genstudio-script skill'i)."]
    import hashlib
    text = (story.get("radio_cut_text") or "").replace("\r\n", "\n").replace("\r", "\n").strip()
    sha = hashlib.sha256(text.encode("utf-8")).hexdigest()
    errs = []
    if not data.get("passed"):
        errs.append(f"SCRIPT_GATE: metin kontrolü geçmedi: {data.get('problems')}")
    if data.get("text_sha256") != sha:
        errs.append("SCRIPT_GATE: script_pass.json bu radio_cut_text metnine ait değil; metin değiştiyse yeniden kontrol et.")
    return errs


def check_storyboard(proj: str) -> list[str]:
    errs = []
    data, err = load_json(os.path.join(proj, "02_storyboard_engines.json"))
    if err:
        return [err]
    if not data.get("carrier_element"):
        errs.append("02_storyboard_engines.json missing continuity carrier_element.")
    is_real_news = bool(data.get("real_product_or_news", False))
    scenes = data.get("scenes", [])
    if not isinstance(scenes, list) or len(scenes) < 2:
        errs.append("02_storyboard_engines.json must contain at least 2 planned scenes.")
        return errs
    engines_used = set()
    for i, sc in enumerate(scenes, 1):
        eng = str(sc.get("engine", "")).strip().lower()
        src_type = str(sc.get("source_type", "")).strip().lower()
        if eng not in ALLOWED_ENGINES:
            errs.append(f"Scene {i}: engine '{eng}' is not an installed GenStudio engine ({sorted(ALLOWED_ENGINES)}).")
        else:
            engines_used.add(eng)
        if is_real_news and src_type in ("ai_product_image", "ai_generated_product"):
            errs.append(f"Scene {i}: AI-generated product image forbidden in real product/news video.")
        if not sc.get("visual_intent"):
            errs.append(f"Scene {i}: missing visual_intent.")
    return errs


def check_audio_report(proj: str) -> list[str]:
    """Check the actual clean narration, not an agent-authored PASS flag."""
    vp = os.path.join(proj, "audio", "voice_report.json")
    data, err = load_json(vp)
    if err:
        return [f"AUDIO_GATE: {err} (run python tools/voice_pipeline.py first)"]
    try:
        from pathlib import Path
        from voice_pipeline import MAX_VOICE_NOISE_DB, measure_floor_stats, measure_lufs
        root = Path(proj).resolve()
        item = data["clean_voice"]
        # All voice pipeline products for a video job belong in audio/.
        # Resolve by basename to allow a Drive project to move between devices.
        clean = (root / "audio" / Path(str(item["path"]).replace("\\", "/")).name).resolve()
        if not clean.is_relative_to(root / "audio") or not clean.is_file():
            return ["AUDIO_GATE: gerçek temiz ses dosyası eksik."]
        if item.get("sha256") != file_sha256(str(clean)):
            return ["AUDIO_GATE: ses raporu güncel ses dosyasına ait değil."]
        reference = data.get("noise_reference")
        if reference:
            ref = (root / "audio" / Path(str(reference["path"]).replace("\\", "/")).name).resolve()
            if not ref.is_file() or reference.get("sha256") != file_sha256(str(ref)):
                return ["AUDIO_GATE: gürültü referansı güncel değil."]
            stats = measure_floor_stats(str(ref))
        else:
            stats = measure_floor_stats(str(clean), duration=data.get("spoken_duration_sec"))
        loudness, peak = measure_lufs(str(clean))
        if not math.isfinite(loudness) or not math.isfinite(peak):
            return ["AUDIO_GATE: ses seviyesi ölçülemedi veya ses sessiz."]
        measured_floor = stats.get("noise_floor_p02_db", stats["noise_floor_p10_db"])
        if data.get("noise_gate_passed") is not True or measured_floor > MAX_VOICE_NOISE_DB:
            return [f"AUDIO_NOISE_FAIL: gerçek p02={measured_floor} dB exceeds {MAX_VOICE_NOISE_DB} dB."]
        if peak > -0.5:
            return [f"AUDIO_PEAK_FAIL: gerçek true peak={peak} dBTP."]
        return []
    except (KeyError, TypeError, ValueError, OSError, RuntimeError, subprocess.SubprocessError) as e:
        return [f"AUDIO_GATE: gerçek ses doğrulaması başarısız: {type(e).__name__}."]


def check_managed_words(proj: str) -> list[str]:
    data, err = load_json(os.path.join(proj, "audio", "word_integrity.json"))
    if err:
        return ["Kelime bütünlüğü kaydı yok."]
    try:
        from pathlib import Path
        import hashlib
        root = Path(proj)
        job = json.loads((root / "job.json").read_text(encoding="utf-8"))
        if job.get("kind") == "audio":
            receipt = json.loads((root / "audio" / "voice_delivery.json").read_text(encoding="utf-8"))
            source = (root / receipt["source"]).resolve()
            if not source.is_relative_to(root.resolve()):
                return ["Ses kaynağı proje dışında."]
            text = (json.loads(source.read_text(encoding="utf-8-sig"))["radio_cut_text"] if source.suffix.lower()==".json" else source.read_text(encoding="utf-8-sig")).strip()
        else:
            text = json.loads((root / "01_story_radio.json").read_text(encoding="utf-8"))["radio_cut_text"].strip()
        if data.get("expected_text_sha256") != hashlib.sha256(text.encode("utf-8")).hexdigest():
            return ["Kelime bütünlüğü kaydı güncel metne ait değil."]
        if data.get("complete") is not True or data.get("raw_sha256") != file_sha256(os.path.join(proj,"audio","raw.wav")) or data.get("clean_sha256") != file_sha256(os.path.join(proj,"audio","clean.wav")) or data.get("master_sha256") != file_sha256(os.path.join(proj,"audio","master_48k.wav")):
            return ["Kelime bütünlüğü güncel ses dosyasına ait değil."]
    except (OSError, TypeError, KeyError):
        return ["Gerçek ses doğrulaması eksik."]
    return []


def check_video_critic(proj: str, video_path: str, require_audio=True) -> list[str]:
    errs = []
    critic_dir = os.path.join(proj, "critic")
    rep_path = os.path.join(critic_dir, "report.json")
    if video_path and os.path.isfile(video_path):
        cp_py = os.path.join(os.path.dirname(os.path.abspath(__file__)), "critic_pack.py")
        r = subprocess.run([sys.executable, cp_py, video_path, critic_dir], capture_output=True, text=True)
        if r.returncode != 0:
            return [f"CRITIC_PACK_EXEC_FAIL: {r.stderr[-300:]}"]
    data, err = load_json(rep_path)
    if err:
        return [f"VIDEO_GATE: {err}"]
    if data.get("warnings"):
        errs.append(f"CRITIC_PACK_WARNINGS: {data['warnings']}")
    if require_audio and not data.get("has_audio"):
        errs.append("VIDEO_GATE: video has no audio track.")
    lufs = float((data.get("loudness") or {}).get("input_i", -99.0))
    if data.get("has_audio"):
        if not math.isfinite(lufs) or not (-16.5 <= lufs <= -12.0):
            errs.append(f"LOUDNESS_OUT_OF_RANGE: {lufs} LUFS (expected -16.5..-12.0).")
        peak = float((data.get("loudness") or {}).get("input_tp", "nan"))
        if not math.isfinite(peak) or peak > -0.5:
            errs.append(f"TRUE_PEAK_FAIL: {peak} dBTP (maximum -0.5).")
        if data.get("audio_sample_rate") != 48000:
            errs.append("AUDIO_SAMPLE_RATE_FAIL: 48000 Hz gerekli.")
    return errs


def _playwright_home() -> str:
    """Resolve Playwright from this checkout, not from a fixed folder."""
    from pathlib import Path
    root = Path(__file__).resolve().parents[1]
    local = root / "tools" / ".runtime" / "video" / "package.json"
    return (local if local.is_file() else root / "package.json").as_uri()


def check_design(proj: str, video_path: str, job) -> list[str]:
    """The finished picture must actually move (Sahi and showreel jobs)."""
    if not job or not (job.get("brand") == "sahi" or job.get("genre") == "motion-showreel"):
        return []
    if not video_path or not os.path.isfile(video_path):
        return []
    try:
        from design_check import check
        return check(video_path, os.path.join(proj, "critic", "contact_sheet.jpg"))["errors"]
    except (ImportError, OSError, ValueError, subprocess.SubprocessError) as e:
        return [f"DESIGN_GATE: video ölçülemedi: {type(e).__name__}."]


def check_html_overflow(html_path: str) -> list[str]:
    """Check rendered DOM text containers for clipping/overflow using installed playwright-core."""
    if not html_path or not os.path.isfile(html_path):
        return []
    node_code = (
        "const {createRequire}=require('module');"
        f"const req=createRequire({json.dumps(_playwright_home())});"
        "const {chromium}=req('playwright-core');"
        "(async()=>{"
        "const b=await chromium.launch({executablePath:'C:\\\\Program Files\\\\Google\\\\Chrome\\\\Application\\\\chrome.exe',headless:true});"
        "const p=await b.newPage({viewport:{width:1080,height:1920}});"
        f"await p.goto('file:///'+{json.dumps(html_path.replace(os.sep, '/'))}.replace(/'/g,'%27'),{{waitUntil:'networkidle'}});"
        "await p.evaluate(()=>document.fonts.ready);"
        "const clipped=await p.evaluate(()=>{"
        "  const bad=[];"
        "  for(const el of document.querySelectorAll('*')){"
        "    const st=getComputedStyle(el);"
        "    if((st.overflow==='hidden'||st.overflowY==='hidden')&&[...el.childNodes].some(n=>n.nodeType===3&&n.textContent.trim())){"
        "      if(el.scrollHeight>el.clientHeight+2||el.scrollWidth>el.clientWidth+2){"
        "        bad.push({tag:el.tagName,id:el.id,cls:el.className,sh:el.scrollHeight,ch:el.clientHeight,sw:el.scrollWidth,cw:el.clientWidth});"
        "      }"
        "    }"
        "  }"
        "  return bad;"
        "});"
        "await b.close();"
        "console.log(JSON.stringify(clipped));"
        "})().catch(e=>{console.error(e);process.exit(2);});"
    )
    r = subprocess.run(["node", "-e", node_code], capture_output=True, text=True)
    if r.returncode != 0:
        return [f"HTML_OVERFLOW_CHECK_ERROR: {r.stderr[-250:]}"]
    try:
        clipped = json.loads(r.stdout.strip().splitlines()[-1])
    except Exception:
        return [f"HTML_OVERFLOW_PARSE_ERROR: {r.stdout[-200:]}"]
    if clipped:
        return [f"TEXT_OR_GLYPH_CLIPPED: {len(clipped)} clipped containers: {clipped[:3]}"]
    return []


def file_sha256(path: str) -> str:
    import hashlib
    h = hashlib.sha256()
    with open(path, "rb") as f:
        for chunk in iter(lambda: f.read(1 << 20), b""):
            h.update(chunk)
    return h.hexdigest()


def check_independent_critic(proj: str, video: str = "") -> list[str]:
    errs = []
    data, err = load_json(os.path.join(proj, "04_independent_critic.json"))
    if err:
        return [err]
    if str(data.get("verdict", "")).upper() != "PASS":
        errs.append(f"INDEPENDENT_CRITIC_NOT_PASS: verdict={data.get('verdict')} issues={data.get('issues')}")
    if not data.get("reviewer_agent") or not data.get("author_agent") or data.get("reviewer_agent") == data.get("author_agent"):
        errs.append("INDEPENDENT_CRITIC_RULE: reviewer_agent must be separate from author_agent.")
    if video and os.path.isfile(video):
        if data.get("video_sha256") != file_sha256(video):
            errs.append("INDEPENDENT_CRITIC_STALE: 04_independent_critic.json video_sha256 bu video surumune ait degil; videoyu yeniden denetle ve hash'i yaz.")
    return errs


def main() -> None:
    p = argparse.ArgumentParser(description="GenStudio 4-stage production & quality gate.")
    p.add_argument("project_dir", help="Path to video project folder")
    p.add_argument("--video", default="", help="Optional path to rendered MP4 to run critic_pack on")
    p.add_argument("--html", default="", help="Optional HTML/HyperFrames scene to test for clipped text/glyphs")
    args = p.parse_args()

    proj = os.path.abspath(args.project_dir)
    from pathlib import Path
    (Path(proj) / "critic" / "production_gate_pass.json").unlink(missing_ok=True)
    job, _ = load_json(os.path.join(proj, "job.json"))
    # Legacy projects retain their existing checks. A new explicitly silent
    # or non-narrated job does not inherit a narration-only gate.
    narration = job is None or bool(job.get("voice") or job.get("news"))
    managed = bool(job and job.get("workflow") == 2)
    failures = {
        "story_radio": check_story(proj) if narration else [],
        "script": check_script(proj) if narration and not (job and job.get("managed_host") and not job.get("news")) else [],
        "storyboard_engines": [] if managed else check_storyboard(proj),
        "audio_noise": check_audio_report(proj) if narration else [],
        "spoken_words": check_managed_words(proj) if narration and job and job.get("managed_host") else [],
        "video_critic_pack": check_video_critic(proj, args.video, require_audio=narration),
        "design": check_design(proj, args.video, job),
        "html_glyph_overflow": check_html_overflow(args.html),
        "independent_critic": [] if managed else check_independent_critic(proj, args.video),
    }
    all_errs = [f"[{k}] {e}" for k, lst in failures.items() for e in lst]
    passed = len(all_errs) == 0
    result = {"project": proj, "verification_scope": "technical" if managed else "legacy", "passed": passed, "error_count": len(all_errs), "failures": failures}
    if args.video and os.path.isfile(args.video):
        result["video"] = os.path.abspath(args.video)
        result["video_sha256"] = file_sha256(args.video)
    elif passed:
        result["passed"] = False
        result["failures"]["video"] = ["--video verilmedi; teslim kapisi video hash'i olmadan gecemez"]
        passed = False

    out_dir = os.path.join(proj, "critic")
    os.makedirs(out_dir, exist_ok=True)
    out_file = os.path.join(out_dir, "production_gate_pass.json" if passed else "production_gate_fail.json")
    with open(out_file, "w", encoding="utf-8") as f:
        json.dump(result, f, indent=2, ensure_ascii=False)

    print(json.dumps(result, indent=2, ensure_ascii=False))
    if not passed:
        sys.exit(1)


if __name__ == "__main__":
    main()
