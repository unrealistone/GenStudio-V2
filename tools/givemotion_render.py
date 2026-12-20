"""Render one trusted, project-local GiveMotion composition. GenStudio owns the final mix."""
import argparse
import json
import os
from pathlib import Path
import re
import shutil
import subprocess
import sys
import tempfile

ROOT = Path(__file__).resolve().parents[1]
VERSION = "0.1.9"


def package():
    for base in (ROOT, Path("/opt/genstudio")):
        pkg = base / "node_modules/givemotion"
        try:
            if (json.loads((pkg/"package.json").read_text())["version"] == VERSION
                    and (pkg/"src/cli.js").is_file() and (pkg/"skills/givemotion/SKILL.md").is_file()):
                return pkg
        except (OSError, KeyError, ValueError):
            continue
    return None


def ready():
    if os.getenv("GENSTUDIO_MANAGED_WORKSPACE") and getattr(os,"getuid",lambda:1)() == 0:
        return False
    pkg = package()
    if not pkg or not all(shutil.which(x) for x in ("node", "ffmpeg", "ffprobe")):
        return False
    probe = """import { findChrome } from './src/browser.js';
    import { spawnSync } from 'node:child_process';
    const p=findChrome()?.path;
    if (+process.versions.node.split('.')[0]<20 || !p || spawnSync(p,['--version'],{timeout:3000}).status!==0) process.exit(1);"""
    try:
        return subprocess.run(["node","--input-type=module","-e",probe],cwd=pkg,
                              capture_output=True,timeout=5).returncode == 0
    except (OSError, subprocess.TimeoutExpired):
        return False


def render(project, html, out, width, height, fps, duration):
    pkg = package()
    root = Path(project).resolve()
    src = (root / html).resolve()
    dst = (root / out).resolve()
    if not pkg or not src.is_relative_to(root) or not dst.is_relative_to(root):
        raise ValueError("GiveMotion 0.1.9 ve proje içi yollar gerekli.")
    if src.suffix != ".html" or dst.suffix != ".mp4" or not 0 < duration <= 14400:
        raise ValueError("HTML, MP4 ve geçerli süre gerekli.")
    dst.parent.mkdir(parents=True, exist_ok=True)
    managed = bool(os.getenv("GENSTUDIO_MANAGED_WORKSPACE"))
    if managed and getattr(os,"getuid",lambda:1)() == 0:
        raise ValueError("Managed GiveMotion requires a non-root browser sandbox.")
    body = src.read_text(encoding="utf-8")
    if re.search(r"<gm-include\b",body,re.I):
        raise ValueError("Use a self-contained scene instead of file includes.")
    env = {k:v for k,v in os.environ.items() if k in (
        "PATH","HOME","USERPROFILE","LOCALAPPDATA","APPDATA","SYSTEMROOT","SystemRoot","WINDIR",
        "TEMP","TMP","TMPDIR","LANG","LC_ALL","LD_LIBRARY_PATH","XDG_CACHE_HOME","CHROME_PATH",
        "GIVEMOTION_CHROME","GIVEMOTION_CHROME_KIND","GIVEMOTION_MAX_BROWSERS","PLAYWRIGHT_BROWSERS_PATH")}
    env.setdefault("GIVEMOTION_MAX_BROWSERS","2")
    with tempfile.TemporaryDirectory(dir=dst.parent) as folder:
        video = Path(folder)/"scene.mp4"
        stage = Path(folder)/"input"
        stage.mkdir()
        (stage/"givemotion.json").write_text("{}\n")
        (stage/src.name).write_text(body,encoding="utf8")
        # Stage only media and fonts, preserving the project /assets URL convention.
        def mount(base, target):
            if not base.is_dir() or base.is_symlink():
                return
            for item in base.iterdir():
                if item.is_symlink() or item.name.startswith(".") or item == Path(folder):
                    continue
                dest = target/item.name
                if item.is_dir():
                    mount(item,dest)
                elif item.suffix.lower() in {".jpg",".jpeg",".png",".webp",".mp4",".mov",".webm",".woff",".woff2",".ttf",".otf",".gif",".avif"}:
                    dest.parent.mkdir(parents=True,exist_ok=True)
                    if not dest.exists():
                        try:
                            os.link(item,dest)
                        except OSError:
                            shutil.copyfile(item,dest)
        mount(root/"assets",stage/"assets")
        mount(src.parent,stage)
        src = stage/src.name
        env["GIVEMOTION_CHROME_ARGS"]="--proxy-server=http://127.0.0.1:1 --proxy-bypass-list=127.0.0.1,localhost"
        args = ["node","--require",str(ROOT/"engine/givemotion/local.cjs"),str(pkg/"src/cli.js"),"render",str(src),"-o",str(video),
                "--width",str(width),"--height",str(height),"--fps",str(fps),
                "--cache-dir",str(dst.parent/".gm-parts"),"--cache-key",dst.stem,"--muted","--json"]
        proc = subprocess.run(args,env=env,cwd=src.parent,capture_output=True,text=True,encoding="utf8",errors="replace")
        if proc.returncode:
            raise ValueError((proc.stdout+" "+proc.stderr)[-1500:])
        info = json.loads(subprocess.check_output(["ffprobe","-v","error","-show_streams","-show_format","-of","json",str(video)]))
        v = next(s for s in info["streams"] if s["codec_type"]=="video")
        if (v["width"],v["height"]) != (width,height) or abs(float(info["format"]["duration"])-duration)>1/fps+.001:
            raise ValueError("GiveMotion sahne ölçüsü veya süresi planla uyuşmuyor.")
        os.replace(video,dst)
        return {"ok":True,"output":str(dst),"engine":"givemotion","version":VERSION}


if __name__ == "__main__":
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument("--project",default=".")
    for flag,kind in (("html",str),("out",str),("width",int),("height",int),("fps",int),("duration",float)):
        p.add_argument("--"+flag,type=kind,required=True)
    try:
        print(json.dumps(render(**vars(p.parse_args()))))
    except (ValueError,OSError,subprocess.SubprocessError,StopIteration) as e:
        print(json.dumps({"problems":[str(e)]},ensure_ascii=False))
        sys.exit(1)
