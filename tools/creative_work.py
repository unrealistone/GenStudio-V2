"""Creative choices are executable project inputs, not approval receipts.
No model/API call, fixed editorial template, rating or review loop lives here.
"""
from __future__ import annotations
import copy
import json
from pathlib import Path
import re

ID = re.compile(r"[a-zA-Z0-9_-]{1,80}\Z")
PHASES = {"script", "visual", "audio", "subtitles", "director", "quality"}


def fail(message):
    from production_run import JobError
    raise JobError(message)


def ident(value):
    if not isinstance(value, str) or not ID.fullmatch(value):
        fail("Yaratıcı iş parçası/karar kimliği geçersiz.")
    return value


def string(value):
    if not isinstance(value, str) or not value.strip():
        fail("Somut üretim içeriği gerekli.")
    return value


def source_files(project, job, phase):
    from production_run import inside, sha
    if phase not in PHASES:
        fail("Uzmanlık alanı geçersiz.")
    rels = ["BRIEF.md", "script/material.md", "claims.json"]
    for key in dict.fromkeys((phase, "director")):
        entry = job.get("phase_contexts", {}).get(key)
        if entry:
            if entry.get("missing"):
                fail("Eksik uzmanlık kaynağı: " + ", ".join(entry["missing"]))
            rels.append(entry["path"])
    if job.get("projectForm") and (Path(project) / "roadmap.lock.json").is_file():
        from roadmap_guard import load_plan
        plan = load_plan(project, job)
        roles = {step["role"] for step in plan["steps"] if "creative:" + phase in step["operations"]}
        rels.extend("parts/.receipts/specialist-" + role + ".json" for role in sorted(roles))
    sources = {}
    for rel in dict.fromkeys(rels):
        f = inside(project, rel, must_exist=False)
        if f.is_file():
            if f.stat().st_size > 2 * 1024 * 1024:
                fail("Yaratıcı karar girdisi çok büyük: " + rel)
            sources[rel] = {"text": f.read_text(encoding="utf-8"), "sha256": sha(f)}
    return sources


def context(project, request):
    from production_run import job_at
    p, j = job_at(project)
    phase = request.get("phase")
    return {"ok": True, "phase": phase, "sources": source_files(p, j, phase),
            "brain": j.get("brain", {}), "brief": j["brief"]}


def target(project, rel, fmt):
    from production_run import inside
    f = inside(project, string(rel), must_exist=False)
    parts = f.relative_to(project).parts
    if not parts or any(x.startswith(".") for x in parts):
        fail("Korunan yaratıcı çıktı yolu.")
    if fmt == "story":
        if parts != ("01_story_radio.json",):
            fail("Seslendirme metni mevcut story kaydına yazılır.")
    elif parts[0] not in ("script", "scenes", "assets", "audio", "build", "exports") or f.name in ("job.json", "BRIEF.md", "plan.json", "claims.json", "PROJECT.md") or f.name.endswith("_context.md") or f.name == "01_story_radio.json":
        fail("Korunan yaratıcı çıktı yolu.")
    return f


def packet_path(project, part):
    from production_run import inside
    return inside(project, "parts/.decisions/" + ident(part) + ".json", must_exist=False)


# Values are real producer input, not a separate application receipt.
# A model interprets the reference; the compiler owns what is actually used.
BOUND_PARAMETERS = {"feature", "duration", "fps", "style", "query", "limit", "language",
                    "font", "primary_hex", "highlight_hex", "outline_hex", "max_words",
                    "mode", "sources", "genre", "technique", "domain"}


def basis_value(refs, anchors, bound):
    if (not isinstance(refs, list) or not refs or
            any(type(i) is not int or not 0 <= i < len(anchors) for i in refs) or
            len(set(refs)) != len(refs)):
        fail("Üretim girdisinin dayanak bağlantısı geçersiz.")
    values = [anchors[i].get("value") for i in refs]
    first = values[0]
    if (type(first) not in (str, int, float, bool) or
            isinstance(first, str) and not first.strip() or
            any(type(v) is not type(first) or v != first for v in values)):
        fail("Aynı üretim girdisine bağlanan dayanaklar tek somut değer taşımalı.")
    bound.update(refs)
    return first


def recipe(project, option, anchors=None, bound=None):
    from work_units import read_part, select_for_project
    if not isinstance(option, dict):
        fail("Üretim seçeneği nesne olmalı.")
    anchors = anchors if anchors is not None else []
    bound = bound if bound is not None else set()
    out = {"id": ident(option.get("id")), "direction": string(option.get("direction"))}
    artifact = option.get("artifact")
    operator = option.get("operator")
    if artifact is None and operator is None:
        fail("Seçenek gerçek çıktı veya çalıştırılacak işlem içermeli.")
    if artifact is not None:
        if not isinstance(artifact, dict):
            fail("Çıktı tarifi geçersiz.")
        fmt = artifact.get("format", "text")
        if fmt not in ("text", "story"):
            fail("Yaratıcı çıktı biçimi geçersiz.")
        dest = target(project, artifact.get("path"), fmt)
        sep = artifact.get("separator", "\n\n")
        if sep not in ("", " ", "\n", "\n\n"):
            fail("Parçalar arası birleştirme biçimi geçersiz.")
        segments = artifact.get("segments")
        if not isinstance(segments, list) or not segments:
            fail("Çıktının gerçek parçaları gerekli.")
        seen = set()
        units = []
        for segment in segments:
            if not isinstance(segment, dict):
                fail("Çıktı parçası nesne olmalı.")
            key = ident(segment.get("id"))
            fields = set(segment) & {"literal", "direction", "from_basis"}
            if key in seen or len(fields) != 1:
                fail("Her çıktı parçası tek bir içerik veya üretim kararı taşımalı.")
            seen.add(key)
            field = next(iter(fields))
            if field == "from_basis":
                units.append({"id": key, "literal": string(basis_value(segment[field], anchors, bound))})
            else:
                units.append({"id": key, field: string(segment[field])})
        if operator is None and not any("literal" in u for u in units):
            fail("Yalnız açıklama değil, seçimin çıktıya taşınan somut içeriği gerekli.")
        if fmt == "story" and "literal" not in units[0]:
            fail("Seçilen gerçek açılış metnin ilk parçası olmalı.")
        out["artifact"] = {"format": fmt, "path": dest.relative_to(project).as_posix(), "separator": sep, "segments": units}
        if fmt == "story":
            meta = artifact.get("metadata", {})
            if not isinstance(meta, dict) or "radio_cut_text" in meta or "hook" in meta:
                fail("Metin ve giriş üretim kararından oluşturulur.")
            out["artifact"]["metadata"] = copy.deepcopy(meta)
    if operator is not None:
        if not isinstance(operator, dict):
            fail("Araç girdisi nesne olmalı.")
        concrete = copy.deepcopy(operator)
        for field, value in concrete.items():
            if isinstance(value, dict) and "from_basis" in value:
                if field not in BOUND_PARAMETERS or set(value) != {"from_basis"}:
                    fail("Bu araç alanı dayanakla değiştirilemez: " + field)
                concrete[field] = basis_value(value["from_basis"], anchors, bound)
        q = read_part(project, concrete)
        if q.get("operation") == "creative":
            fail("İç içe yaratıcı yürütme yok.")
        selected, _ = select_for_project(project, q)
        if artifact is not None and q.get("source") != out["artifact"]["path"]:
            fail("Seçilen araç, oluşturulan gerçek çıktıyı girdi almalı.")
        out["operator"] = {"request": q, "selected": selected["id"]}
    return out


def prepare(project, request):
    from production_run import job_at, write_json
    p, j = job_at(project)
    part = ident(request.get("id"))
    phase = request.get("phase")
    sources = source_files(p, j, phase)
    options = request.get("candidates")
    if not isinstance(options, list) or not options:
        fail("İşe uygun gerçek üretim seçenekleri gerekli.")
    compiled = []
    for option in options:
        if not isinstance(option, dict):
            fail("Üretim seçeneği nesne olmalı.")
        anchors = option.get("basis")
        if not isinstance(anchors, list) or not anchors:
            fail("Seçenek mevcut malzeme veya onaylı örnekle ilişkilendirilmeli.")
        for anchor in anchors:
            if not isinstance(anchor, dict):
                fail("Karar dayanağı geçersiz.")
            source = sources.get(anchor.get("source"))
            quote = string(anchor.get("quote"))
            if source is None or quote not in source["text"]:
                fail("Karar dayanağı gerçek görev bağlamında bulunamadı.")
        bound = set()
        selected = recipe(p, option, anchors, bound)
        if j.get("workflow") == 2:
            item = selected.get("artifact")
            if item and item["format"] == "story" and phase != "script":
                fail("Metin yalnız script uzmanlığı ile oluşturulur.")
            if item and item["format"] == "text":
                score = phase == "audio" and selected.get("operator", {}).get("selected") == "ft-score" and re.fullmatch(r"audio/[a-zA-Z0-9_/-]+\.json", item["path"])
                if not score and (phase != "visual" or not re.fullmatch(r"(?:scenes|build)/[a-zA-Z0-9_/-]+\.(?:html|json)", item["path"])):
                    fail("Yaratıcı sahne yalnız visual bağlamında ve sahne klasöründe oluşturulur.")
        # In current workflows, an attached quote alone cannot satisfy the
        # specialist/factual input requirement. The compiled value must be
        # an actual output segment or supported parameter.
        if j.get("workflow") == 2:
            required = j.get("phase_contexts", {}).get(phase) or j.get("phase_contexts", {}).get("director")
            required_sources = {required["path"]} if required else {"BRIEF.md"}
            if phase == "script" and j.get("news"):
                required_sources.add("script/material.md")
                # A citation hidden in the body cannot support an unrelated lede.
                if item and item["format"] == "story":
                    opening = option["artifact"]["segments"][0]
                    opening_sources = {anchors[i]["source"] for i in opening.get("from_basis", [])}
                    if not required_sources <= opening_sources:
                        fail("Haber girişinin kendisini malzeme ve anlatım bağlamına from_basis ile bağla.")
            used = {anchors[i]["source"] for i in bound}
            if not required_sources <= used:
                fail("İlgili dayanak gerçek üretim girdisine bağlanmalı: " + ", ".join(sorted(required_sources - used)))
            if required:
                from input_contract import check_basis
                if selected.get("operator", {}).get("selected") == "givemotion":
                    rules = required["constraints"]
                    required = {**required, "constraints": {**rules, "skills": [*rules.get("skills", []), "givemotion/SKILL.md"]}}
                check_basis(required, sources[required["path"]]["text"], anchors, bound)
        selected["basis"] = anchors
        compiled.append(selected)
    if len({o["id"] for o in compiled}) != len(compiled):
        fail("Tekrarlanan seçenek kimliği.")
    chosen = next((o for o in compiled if o["id"] == request.get("selected")), None)
    if chosen is None:
        fail("Gerçek bir üretim seçeneği seçilmeli.")
    # For the existing news-writing skill the comparison is real openings,
    # not three arbitrary labels. An explicit user-supplied opening is fixed.
    if phase == "script" and chosen.get("artifact", {}).get("format") == "story":
        openings = {tuple(re.findall(r"\w+", o["artifact"]["segments"][0]["literal"].casefold())) for o in compiled
                    if o.get("artifact", {}).get("format") == "story"}
        fixed = request.get("fixed_opening")
        if j.get("news") and len(openings) < 3 and not (
                isinstance(fixed, str) and fixed in j["brief"] and fixed == chosen["artifact"]["segments"][0]["literal"]):
            fail("Mevcut haber skill'indeki üç farklı gerçek giriş açısını seçime kat.")
        style = j.get("phase_contexts", {}).get("script", {}).get("path")
        if style and not any(a["source"] == style for a in chosen["basis"]):
            fail("Seçilen açılış mevcut onaylı anlatım bağlamına dayanmalı.")
        if j.get("news") and not ("script/material.md" in sources and "claims.json" in sources and any(a["source"] == "script/material.md" for a in chosen["basis"])):
            fail("Haberin gerçek malzemesi ve iddiaları seçilen anlatımın girdisi olmalı.")
    packet = {"schema": 1, "job": j["id"], "part": part, "phase": phase,
              "goal": string(request.get("goal")), "selected": chosen,
              "sources": {k: v["sha256"] for k, v in sources.items()}}
    # The alternatives and choice are useful context for the producer, not a
    # quality score. Only the selected concrete recipe can be executed.
    packet["alternatives"] = compiled
    path = packet_path(p, part)
    path.parent.mkdir(parents=True, exist_ok=True)
    write_json(path, packet)
    return {"ok": True, "decision": packet, "producer_input": {"goal": packet["goal"], **chosen},
            "context_sources": packet["sources"]}


def execute(project, request):
    from production_run import job_at, read_json, write_json, sha
    from work_units import execute as run, select_for_project
    p, j = job_at(project)
    part = ident(request.get("id"))
    packet = read_json(packet_path(p, part))
    if packet.get("job") != j["id"] or packet.get("part") != part:
        fail("Yaratıcı karar başka işe ait.")
    if j.get("kind") == "script" and (packet["phase"] != "script" or "operator" in packet["selected"] or packet["selected"].get("artifact", {}).get("format") != "story"):
        fail("Bu görev yalnız metin üretimine yetkilendirildi.")
    current = source_files(p, j, packet["phase"])
    if packet["sources"] != {k: v["sha256"] for k, v in current.items()}:
        fail("Karar girdisi değişti; yalnız etkilenen parçanın seçimini güncelle.")
    if set(request) - {"id", "operation", "fills"}:
        fail("Üretim sırasında seçilen yöntem ayrı bir istekle değiştirilemez.")
    chosen = packet["selected"]
    artifact = chosen.get("artifact")
    from roadmap_guard import allowed, remember
    planned = allowed(p, j, "creative:" + packet["phase"], output=artifact["path"] if artifact else None)
    if planned and not artifact:
        fail("Onaylı yaratıcı iş adımı gerçek bir üretim girdisi oluşturmalı.")
    fills = request.get("fills", {})
    if not isinstance(fills, dict):
        fail("Üretilecek parça içerikleri geçersiz.")
    result = {"ok": True, "part": part, "operation": "creative", "selected": chosen["id"], "phase": packet["phase"]}
    if artifact is not None:
        segments = artifact["segments"]
        if set(fills) != {s["id"] for s in segments if "direction" in s}:
            fail("Seçilen akışın değişken parçaları birebir doldurulmalı.")
        text = artifact["separator"].join(s["literal"] if "literal" in s else string(fills[s["id"]]) for s in segments)
        dest = target(p, artifact["path"], artifact["format"])
        dest.parent.mkdir(parents=True, exist_ok=True)
        if artifact["format"] == "story":
            # The existing script skill's measurable requirements are part
            # of the writer itself. A rejected candidate never becomes the
            # current story, and cannot reach narration or rendering.
            accepted = None
            if j.get("workflow") == 2:
                from input_contract import check_story, check_facts
                script_ctx = j.get("phase_contexts", {}).get("script")
                if script_ctx:
                    check_story(script_ctx, text)
                if j.get("news"):
                    check_facts(text, read_json(p / "claims.json"))
            if j.get("workflow") == 2 and j.get("news"):
                from script_check import evaluate_story, record_result
                accepted = evaluate_story(str(p), text, j)
                if not accepted["passed"]:
                    fail("Metin üretim girdisi geçersiz: " + " | ".join(accepted["problems"]))
            write_json(dest, {**artifact["metadata"], "hook": segments[0]["literal"], "radio_cut_text": text})
            if accepted is not None:
                record_result(str(p), accepted)
        else:
            dest.write_text(text, encoding="utf-8", newline="\n")
        result.update(output=artifact["path"], sha256=sha(dest), text=text if packet["phase"] == "script" else None)
        remember(p, j, planned, artifact["path"], result)
    elif fills:
        fail("Bu karar yalnız seçilen aracı çalıştırır.")
    if "operator" in chosen:
        op = chosen["operator"]
        actual, _ = select_for_project(p, op["request"])
        if actual["id"] != op["selected"]:
            fail("Seçilen aracın erişimi değişti; yalnız bu iş parçasını yeniden seç.")
        execution = run(p, op["request"], _compiled=artifact is not None)
        result["execution"] = execution
        if execution.get("ok") is not True or execution.get("pending"):
            return {**result, "ok": False, "pending": True}
    result["decision_sha256"] = sha(packet_path(p, part))
    from production_run import inside
    receipt = inside(p, "parts/.receipts/creative-" + part + ".json", must_exist=False)
    receipt.parent.mkdir(parents=True, exist_ok=True)
    write_json(receipt, result)
    return result


def story_current(project):
    from production_run import read_json, sha
    p = Path(project)
    story = p / "01_story_radio.json"
    if not story.is_file():
        return False
    try:
        job = read_json(p / "job.json") if (p / "job.json").is_file() else {}
        if job.get("native_workshop"):
            from production_run import inside
            receipt = read_json(p / "parts/.receipts/workshop-story.json")
            deps = receipt.get("dependencies")
            if receipt.get("job") != job["id"] or receipt.get("sha256") != sha(story) or not isinstance(deps, dict):
                return False
            if job.get("news") and not {"claims.json", "script/material.md"} <= set(deps):
                return False
            return all(sha(inside(p, rel)) == digest for rel,digest in deps.items())
    except (OSError, ValueError, KeyError, TypeError, RuntimeError):
        return False
    for file in (p / "parts" / ".receipts").glob("creative-*.json"):
        try:
            receipt = read_json(file)
            if receipt.get("ok") is True and receipt.get("phase") == "script" and receipt.get("output") == "01_story_radio.json" and receipt.get("sha256") == sha(story) and receipt.get("decision_sha256") == sha(packet_path(p, receipt["part"])):
                packet = read_json(packet_path(p, receipt["part"]))
                job_path = p / "job.json"
                if job_path.is_file():
                    job = read_json(job_path)
                    if packet.get("job") != job.get("id"):
                        continue
                    if job.get("workflow") == 2:
                        if packet.get("sources") != {k: v["sha256"] for k, v in source_files(p, job, "script").items()}:
                            continue
                        if job.get("news"):
                            from script_check import text_sha
                            accepted = read_json(p / "critic/script_pass.json")
                            if accepted.get("passed") is not True or accepted.get("text_sha256") != text_sha(read_json(story)["radio_cut_text"]):
                                continue
                            if accepted.get("input_sha256") != {rel: sha(p / rel) for rel in ("script/material.md", "claims.json")}:
                                continue
                return True
        except (OSError, ValueError, KeyError, TypeError, RuntimeError):
            continue
    return False
