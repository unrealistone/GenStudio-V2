"""Local motion reference/beat, soundtrack onset and optional loop review using upstream analyzers."""
import argparse
import json
from pathlib import Path
import subprocess
import sys
import tempfile
import shutil
import hashlib

ROOT = Path(__file__).resolve().parents[1]
ENGINE = ROOT / "engine/motion-review"


def relocate(value, old, new):
    if isinstance(value, dict):
        return {k:relocate(v,old,new) for k,v in value.items()}
    if isinstance(value, list):
        return [relocate(v,old,new) for v in value]
    if isinstance(value, str) and value.startswith(str(old) + str(Path("/"))):
        return str(new) + value[len(str(old)):]
    return value


def review(source, output, bpm=None, first=0, events=None, loop=False):
    source, output = Path(source).resolve(), Path(output).resolve()
    if not source.is_file() or source.suffix.lower() not in (".mp4", ".mov", ".mkv", ".webm"):
        raise ValueError("Local video file required")
    output.parent.mkdir(parents=True, exist_ok=True)
    # Isolate an analysis attempt so a failed run cannot reuse an old report.
    with tempfile.TemporaryDirectory(prefix="motion-review-",dir=output.parent) as folder:
        stage = Path(folder)
        args = ["node", str(ENGINE/"mort1d/ref-sheet.mjs"), str(source), "--out", str(stage)]
        if bpm is not None:
            args += ["--bpm",str(bpm),"--first",str(first)]
        subprocess.run(args, check=True)
        analysis = stage / (source.stem + ".json")
        if not analysis.is_file():
            raise ValueError("Reference analyzer returned no report")
        info = json.loads(subprocess.check_output(["ffprobe","-v","error","-show_streams","-of","json",str(source)]))
        if any(s.get("codec_type")=="audio" for s in info["streams"]):
            from production_inputs import audio_settings
            standard = audio_settings(ROOT)
            args = [sys.executable,str(ENGINE/"motionsmith/audio_check.py"),str(source),
                    "--target-lufs",standard["lufs"],"--max-true-peak",standard["peak"],
                    "--report",str(stage/"audio-check.json"),"--spectrogram",str(stage/"spectrogram.png")]
            if events:
                args += ["--events",events]
            subprocess.run(args,check=True)
        loop_code = 0
        if loop:
            loop_code = subprocess.run([sys.executable,str(ENGINE/"motionsmith/loop_check.py"),str(source),
                                        "--report",str(stage/"loop.json")]).returncode
        output.mkdir(parents=True,exist_ok=True)
        files = []
        for file in stage.iterdir():
            if file.is_file():
                target = output / file.name
                if file.suffix == ".json":
                    data = relocate(json.loads(file.read_text(encoding="utf8")),stage,output)
                    target.write_text(json.dumps(data,ensure_ascii=False,indent=2),encoding="utf8")
                else:
                    shutil.copyfile(file,target)
                files.append(file.name)
        with source.open("rb") as f:
            digest=hashlib.file_digest(f,"sha256").hexdigest()
        (output/"review.json").write_text(json.dumps({"source":str(source),"source_sha256":digest,"files":sorted(files),
                                                      "loop_passed":not loop_code if loop else None}),encoding="utf8")
        if loop_code:
            raise ValueError("Loop seam check did not pass; inspect loop.json")
    print(json.dumps({"ok":True,"output":str(output),"reference":str(output/analysis.name),
                      "audio_measured": any(s.get("codec_type")=="audio" for s in info["streams"]),"loop_checked":loop}))


if __name__=="__main__":
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument("source")
    p.add_argument("--out",required=True)
    p.add_argument("--bpm",type=float)
    p.add_argument("--first",type=float,default=0)
    p.add_argument("--events")
    p.add_argument("--loop",action="store_true")
    a=p.parse_args()
    try:
        review(a.source,a.out,a.bpm,a.first,a.events,a.loop)
    except (ValueError,OSError,subprocess.SubprocessError) as exc:
        print(json.dumps({"problems":[str(exc)]}))
        sys.exit(1)
