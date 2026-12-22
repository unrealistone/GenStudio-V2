"""Commit real native-agent outputs under the existing checked roadmap."""
import hashlib
import json
import sys
from pathlib import Path
from urllib.parse import urlsplit
ROOT = Path(__file__).resolve().parents[1]
sys.path[:0] = [str(ROOT / "tools"), str(ROOT / "managed")]
from production_run import job_at, inside, read_json, write_json, sha, JobError
from roadmap_guard import allowed, remember
from script_check import evaluate_story, record_result, sentences
from input_contract import check_story

def normalized(text):
    return " ".join(str(text).split())

def source_path(p, url):
    return p / "script/sources" / (hashlib.sha256(url.encode("utf-8")).hexdigest() + ".json")

def verified_claims(p):
    claims = read_json(inside(p, "claims.json"))
    if not isinstance(claims, list) or not claims:
        raise JobError("Kaynaklı haber iddiaları gerekli.")
    evidence = {}
    for claim in claims:
        if claim.get("status") == "excluded":
            continue
        hosts = set()
        for item in claim.get("sources", []):
            url = item.get("url", "")
            quote = normalized(item.get("quote", ""))
            f = source_path(p, url)
            rec = read_json(inside(p, f))
            if rec.get("url") != url or len(quote) < 12 or quote not in normalized(rec.get("text", "")):
                raise JobError("İddianın alıntısı getirilen gerçek kaynakta yok.")
            host = urlsplit(url).hostname
            if host:
                hosts.add(host.removeprefix("www."))
            evidence[f.relative_to(p).as_posix()] = sha(f)
        if len(hosts) < 2:
            raise JobError("Haber iddiası iki ayrı kaynakla desteklenmeli.")
    return claims, evidence

def story(p, j, draft):
    step = allowed(p, j, "creative:script", output="01_story_radio.json")
    data = read_json(inside(p, draft))
    text = data.get("radio_cut_text", "").strip()
    if not text or not all(data.get(k) for k in ("hook", "genre", "channel")) or not isinstance(data.get("acts"), list) or len(data["acts"]) < 3:
        raise JobError("Gerçek senaryo, giriş ve anlatım yapısı gerekli.")
    if not text.startswith(data["hook"].strip()):
        raise JobError("Açılış metinle uyuşmuyor.")
    ctx = j.get("phase_contexts", {}).get("script")
    if ctx:
        check_story(ctx, text)
    deps = {}
    if j.get("news"):
        claims, evidence = verified_claims(p)
        live = {normalized(s).rstrip(".!?") for c in claims if c.get("status") != "excluded" for s in sentences(c["text"])}
        if any(normalized(s).rstrip(".!?") not in live for s in sentences(text)):
            raise JobError("Metindeki bir cümle kaynaklı iddia kaydında yok.")
        verdict = evaluate_story(str(p), text, j)
        record_result(str(p), verdict)
        if not verdict["passed"]:
            raise JobError("Metin kontrolü: " + "; ".join(verdict["problems"]))
        deps = {**verdict["input_sha256"], **evidence}
    if ctx:
        deps[ctx["path"]] = ctx["sha256"]
    target = p / "01_story_radio.json"
    write_json(target, {**data, "radio_cut_text": text})
    write_json(p / "parts/.receipts/workshop-story.json", {"job": j["id"], "sha256": sha(target), "dependencies": deps})
    remember(p, j, step, "01_story_radio.json", {"ok": True})
    return {"ok": True, "output": "01_story_radio.json", "sha256": sha(target)}

def source(p, url):
    from research import read
    result = read(url)
    f = inside(p, source_path(p, result["url"]).relative_to(p).as_posix(), must_exist=False)
    write_json(f, result)
    return {"ok": True, "url": result["url"], "file": f.relative_to(p).as_posix(), "text": result["text"]}

def main():
    args = json.load(sys.stdin)
    p,j = job_at(args["project"])
    if j.get("native_workshop") is not True:
        raise JobError("Native atölye görevi gerekli.")
    op = args["operation"]
    if op == "story":
        result = story(p,j,args["draft"])
    elif op == "source":
        result = source(p,args["url"])
    else:
        raise JobError("Bilinmeyen atölye işlemi.")
    print(json.dumps(result,ensure_ascii=False))
if __name__ == "__main__":
    try:
        main()
    except (OSError, ValueError, KeyError, TypeError, RuntimeError) as e:
        print(json.dumps({"ok":False,"error":str(e)[:1200]},ensure_ascii=False))
        sys.exit(1)
