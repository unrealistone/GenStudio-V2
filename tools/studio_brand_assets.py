"""Use existing SAHI engines and real locally available font files."""
import os
import shutil
from pathlib import Path

ROOT=Path(__file__).resolve().parents[1]

def locate(kind):
    if kind not in ("fonts","references"):
        raise ValueError("Unknown brand asset kind")
    configured=os.environ.get("GENSTUDIO_SAHI_"+kind.upper()+"_DIR")
    roots=[Path(configured).expanduser()] if configured else [
        ROOT/"brands/sahi"/kind,
        ROOT.parent/"GenStudio"/"brands/sahi"/kind,
        ROOT.parent/"GenStudio-GiveMotion"/"brands/sahi"/kind,
    ]
    if not configured and kind=="fonts":
        roots += [p.with_name("Fonts") for p in roots]
    suffixes={".ttf",".otf"} if kind=="fonts" else {".png",".jpg",".jpeg",".webp",".avif"}
    for candidate in roots:
        try:
            if candidate.is_dir() and any(p.is_file() and p.suffix.lower() in suffixes for p in candidate.rglob("*")):
                return candidate.resolve()
        except OSError:
            continue
    return None

def inventory():
    return {k:str(p) if (p:=locate(k)) else None for k in ("fonts","references")}

def build_brand_output(project, job, request, operation):
    from production_run import JobError, inside, write_json, sha
    p=Path(project)
    if job.get("brand")!="sahi":
        raise JobError("SAHİ marka aracı yalnız SAHİ işi için kullanılabilir.")
    expected="color_script.json" if operation=="palette" else "type_script.json"
    if request.get("output")!=expected:
        raise JobError("Marka aracı sabit gerçek çıktı yolunu kullanır: "+expected)
    dest=inside(p,expected,must_exist=False)
    domain=request.get("domain","general")
    mood=request.get("mood","analytical")
    if operation=="palette":
        from color_palette import build_palette, render_css
        source=inside(p,request["extract_from"]) if request.get("extract_from") else None
        data=build_palette(domain=domain,mood=mood,theme=request.get("theme","dark"),
            harmony=request.get("harmony"),subject_hex=request.get("subject_hex"),
            extract_from=source,avoid_pair=request.get("avoid_pair"),brand="sahi")
        if not data["audit"]["all_gates_pass"]:
            raise JobError("Renk kontrastı ve palet kontrolü geçmedi.")
        css=inside(p,"palette.css",must_exist=False)
        css.write_text(render_css(data),encoding="utf-8")
    else:
        from type_system import build_type_script, render_typography_css
        fonts=locate("fonts")
        if not fonts:
            raise JobError("Gerçek SAHİ fontları bulunamadı; yedek font seçilmedi.")
        data=build_type_script(domain=domain,mood=mood,aspect=job.get("aspect") or "9:16",
            guest=request.get("guest"),aesthetic=request.get("aesthetic"),brand="sahi",fonts_dir=fonts)
        roles=data["roles"]
        if roles["serif"] not in ("GT Sectra","Optima Nova LT Pro") or roles["sans"] not in ("Söhne","Aeonik","Futura PT") or roles["mono"]!="GT Pressura Mono":
            raise JobError("SAHİ'nin doğrulanmış çekirdek fontları eksik; marka dışı font kullanılmadı.")
        target=inside(p,"assets/fonts",must_exist=False)
        target.mkdir(parents=True,exist_ok=True)
        for faces in data["faces"].values():
            for face in faces:
                src=Path(face["path"]).resolve()
                if not src.is_relative_to(fonts) or not src.is_file():
                    raise JobError("Onaylı font kaynağı dışında dosya.")
                dst=target/(sha(src)[:12]+"-"+src.name)
                if not dst.is_file() or sha(dst)!=sha(src):
                    shutil.copyfile(src,dst)
                face["path"]=str(dst)
        data["fonts_dir"]=str(target)
        css=inside(p,"typography.css",must_exist=False)
        css.write_text(render_typography_css(data,p),encoding="utf-8")
    write_json(dest,data)
    return dest,{"ok":True,"output":str(dest),"sha256":sha(dest),"css":str(css)}
