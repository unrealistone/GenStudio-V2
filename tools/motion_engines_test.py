"""Offline creative operator regression with actual native video, score and assembly."""
import argparse
import json
import os
from pathlib import Path
import shutil
import tempfile
from unittest.mock import patch
import uuid

import production_run as pr
import work_units as wu
from motion_engines import ready


FT_SCENE = """
import { spring, morphPath, SHAPES, TAU } from '/engine/core.js';
export default {draw(ctx,t,api) {
  const {W,H}=api;
  ctx.fillStyle='#13232b'; ctx.fillRect(0,0,W,H);
  ctx.save(); ctx.translate(W/2,H/2);
  const s=.2+.76*spring(t,12,7);
  ctx.scale(s,s); ctx.fillStyle='#faad48';
  ctx.beginPath(); ctx.arc(0,0,H*.25,0,TAU); ctx.fill();
  ctx.restore();
  ctx.font="bold 70px 'Barlow Condensed'";
  ctx.fillStyle='#ffffff'; ctx.textAlign='center'; ctx.fillText('HAREKET',W/2,H*.84);
}};
"""

GPU_SCENE = """
out vec4 o;
void main() {
    vec2 p=P();
    float theta=uTime*4.;
    vec2 q=p-vec2(.13*cos(theta),.13*sin(theta));
    float d=length(q)-(.15+.035*sin(theta));
    float a=fill(d);
    o=vec4(mix(vec3(.025,.06,.09),vec3(.1,.9,.6),a),1.);
}
"""

HF_SCENE = """<!doctype html>
<html><head><meta charset="utf-8"><style>
html,body{margin:0;background:#13232b;color:#fff;font-family:Arial}
#root{position:relative;width:1920px;height:1080px;overflow:hidden}
#disc{position:absolute;left:780px;top:360px;width:360px;height:360px;border-radius:50%;background:#faad48}
#label{position:absolute;width:100%;top:820px;text-align:center;font-size:80px;font-weight:bold}
</style><script src="assets/vendor/gsap.min.js"></script></head>
<body><div id="root" data-composition-id="main" data-start="0" data-duration="1" data-width="1920" data-height="1080">
<div id="scene" class="clip" data-start="0" data-duration="1" data-track-index="0"><div id="disc"></div><div id="label">RİTİM</div></div></div>
<script>const tl=gsap.timeline({paused:true});tl.fromTo("#disc",{scale:0.4,x:-300},{scale:1,x:320,duration:0.95,ease:"power3.out"},0);
window.__timelines={main:tl};</script></body></html>"""


def choose(project, phase, request, spec):
    ctx = wu.prepare(project, dict(id=request["id"], operation="creative", phase=phase, context_only=True))
    name = f"script/{phase}_context.md"
    text = ctx["sources"][name]["text"]
    _, job = pr.job_at(project)
    skill_rules = job["phase_contexts"][phase]["constraints"]
    body_names = skill_rules["skills"] + skill_rules["external"]
    value = spec if isinstance(spec, str) else json.dumps(spec, ensure_ascii=False)
    basis = []
    for source in body_names:
        body = text.partition("# Kaynak: " + source + "\n\n")[2].split("\n\n---\n\n# ",1)[0]
        if body.startswith("---\n"):
            body = body.partition("\n---\n")[2]
        quote = next(line.strip() for line in body.splitlines() if len(line.strip()) >= 12 and not line.lstrip().startswith("#"))
        basis.append(dict(source=name, quote=quote, value=value))
    option = dict(id="native", direction="Render the native scene and beat events", basis=basis, operator=request,
                  artifact=dict(format="text", path=request["source"], segments=[dict(id="payload", from_basis=list(range(len(basis))))]))
    result = wu.prepare(project, dict(id=request["id"], operation="creative", phase=phase,
                                     goal="Actual engine integration", candidates=[option], selected="native"))
    assert result["producer_input"]["id"] == "native"
    return wu.execute(project, dict(id=request["id"], operation="creative", fills={}))


def trial(sample):
    for engine in ("ft-motion", "ft-score", "reelforge-gpu", "hyperframes"):
        assert ready(engine), f"{engine} unavailable"
    p = Path(pr.prepare(dict(kind="video", id=str(uuid.uuid4()), brief="Integration regression, independent motion test.",
                             genre="motion-showreel", aspect="16:9", durationSeconds=3, creative_protocol=True,
                             voice=False))["workspace"])
    for id_, engine, spec in (
        ("ft", "ft-motion", dict(scene=FT_SCENE, bpm=120, subframes=2,
                                fonts={"css":["@fontsource/barlow-condensed/800.css"],"preload":["800 40px 'Barlow Condensed'"]})),
        ("gpu", "reelforge-gpu", dict(shader=GPU_SCENE, bpm=120, subframes=2,
                                     post=dict(bloom=0,grain=0,ca=0,vignette=0),
                                     text=[dict(value="DÖNÜŞÜM",size=.1,y=-.3,end=1)])),
        ("hf", "hyperframes", HF_SCENE)
    ):
        source = f"scenes/{id_}/index.html" if engine == "hyperframes" else f"scenes/{id_}.json"
        req = dict(id=id_, operation="render", feature=engine, source=source,
                   output=f"scenes/{id_}.mp4", duration=1, fps=60)
        assert wu.select(req)[0]["id"] == engine
        result = choose(p,"visual",req,spec)
        assert result["ok"]
        streams=pr.probe(p/req["output"])["streams"]
        assert len(streams)==1 and streams[0]["nb_frames"]=="60"
        assert streams[0]["r_frame_rate"]=="60/1"
        print(f"{engine}: 60 actual frames")
    score = dict(id="score",operation="score",feature="ft-score",source="audio/score.json",
                 output="audio/score.wav",duration=3)
    events = [dict(beat=b,kind=k,gain=g) for b,k,g in ((0,"kick",.8),(.5,"hat",.15),(1,"snare",.5),(2,"kick",.8),(3,"snare",.5))]
    events += [dict(beat=0,kind="bass",note=36,gain=.4),dict(beat=2,kind="pluck",note=60,gain=.4),
               dict(beat=4,kind="kick",gain=.8),dict(beat=5,kind="bell",note=84,length=.25,gain=.35)]
    assert choose(p,"audio",score,dict(bpm=120,events=events))["ok"]
    mix=wu.execute(p,dict(id="mixed",operation="audio",source="audio/score.wav",output="audio/master.wav"))
    assert mix["ok"] and mix["music"]
    pr.write_json(p/"scenes/manifest.json",[dict(file=f"scenes/{n}.mp4") for n in ("ft","gpu","hf")])
    result=wu.execute(p,dict(id="assembled",operation="assemble",source="scenes/manifest.json",audio="audio/master.wav",output="exports/final.mp4",fps=60))
    assert result["ok"]
    out=p/"exports/final.mp4"
    streams=pr.probe(out)["streams"]
    assert streams[0]["nb_frames"]=="180" and streams[0]["r_frame_rate"]=="60/1"
    assert streams[1]["sample_rate"]=="48000"
    pr.run(["ffmpeg","-v","error","-i",out,"-f","null","-"])
    review=wu.execute(p,dict(id="measured",operation="review",feature="motion-analysis",source="exports/final.mp4",
                            output="critic/motion",bpm=120,event_times=[0,1,2]))
    assert review["ok"] and (p/"critic/motion/final.json").is_file() and (p/"critic/motion/audio-check.json").is_file()
    if sample:
        shutil.copyfile(out,sample)
        shutil.copytree(p/"critic/motion",Path(sample).with_suffix("").with_name(Path(sample).stem+"-review"),dirs_exist_ok=True)
    print("FT-Motion + ReelForge GPU + HyperFrames + FT score + GenStudio 60fps assembly OK")


if __name__ == "__main__":
    parser=argparse.ArgumentParser()
    parser.add_argument("--sample")
    args=parser.parse_args()
    with tempfile.TemporaryDirectory(prefix="gs-motion-test-") as tmp, patch.dict(os.environ, {
        "GENSTUDIO_JOB_HOME":tmp,"GENSTUDIO_PROJECTS_DIR":"","GENSTUDIO_PROJECTS_REMOTE":"","GENSTUDIO_ENV_REMOTE":""
    }):
        trial(args.sample)
