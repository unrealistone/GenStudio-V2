"""Execution contract for an explicitly approved roadmap.

Typed operators publish receipts for their checked real outputs. Downstream
execution checks the current artifact digest and exact approved step.
"""
from pathlib import Path
import hashlib
import json


def digest(value):
    return hashlib.sha256(json.dumps(value, ensure_ascii=False, sort_keys=True,
                                     separators=(",", ":")).encode("utf-8")).hexdigest()


def load_plan(project, job):
    if not job.get("projectForm"):
        return None
    from production_run import JobError, read_json
    lock = Path(project) / "roadmap.lock.json"
    if not lock.is_file():
        raise JobError("Kullanıcı yol haritasını onaylamadan üretim başlatılamaz.")
    plan = read_json(lock)
    body = {k: v for k, v in plan.items() if k != "sha256"}
    encoded = json.dumps(body, ensure_ascii=False, separators=(",", ":")).encode("utf-8")
    if hashlib.sha256(encoded).hexdigest() != plan.get("sha256"):
        raise JobError("Kilitli yol haritası bütünlük kontrolünden geçmedi.")
    if plan.get("approval") != job.get("approvedForm"):
        raise JobError("Yol haritasının onaylı formu iş kaydıyla uyuşmuyor.")
    return plan


def output_for(request):
    return {"voice": "audio/master_48k.wav", "finish": "critic/job_delivery.json"}.get(
        request.get("operation"), request.get("output"))


def candidates_for(project, job, request, candidates):
    if not job.get("projectForm") or not (Path(project) / "roadmap.lock.json").is_file():
        return candidates
    from production_run import JobError
    plan = load_plan(project, job)
    operation, output = request.get("operation"), output_for(request)
    output = str(output).replace("\\", "/") if output is not None else None
    choices = {op.split("@", 1)[1] for step in plan["steps"]
               if output is None or output in step["outputs"]
               for op in step["operations"] if op.startswith(str(operation) + "@")}
    if not choices:
        raise JobError("İşlem veya çıktı kilitli yol haritasında yok: " + str(operation))
    return [c for c in candidates if c["id"] in choices]


def artifact_digest(candidate, operation=""):
    if candidate.is_symlink():
        return None
    if candidate.is_file() and candidate.stat().st_size:
        h = hashlib.sha256()
        with candidate.open("rb") as f:
            for chunk in iter(lambda: f.read(1024 * 1024), b""):
                h.update(chunk)
        return h.hexdigest()
    if candidate.is_dir():
        entries = []
        for f in sorted(candidate.rglob("*")):
            if f.is_symlink():
                return None
            if f.is_file():
                d = artifact_digest(f)
                if not d:
                    return None
                entries.append([f.relative_to(candidate).as_posix(), d])
        return digest(entries) if entries else None
    if operation.startswith("timeline@"):
        entries = [[ext, artifact_digest(candidate.with_suffix(ext))]
                   for ext in (".otio", ".fcpxml", ".edl") if candidate.with_suffix(ext).is_file()]
        return digest(entries) if entries and all(v for _, v in entries) else None
    return None


def receipt_path(project, step, artifact):
    return Path(project) / "parts" / ".receipts" / ("roadmap-" + digest([step["id"], artifact]) + ".json")


def remember(project, job, step, output, result):
    if not step or result.get("ok") is not True or result.get("pending"):
        return
    from production_run import JobError, inside, write_json
    p = Path(project)
    rel = str(output).replace("\\", "/")
    if rel not in step["outputs"]:
        raise JobError("Gerçek çıktı onaylı işlemle uyuşmuyor: " + rel)
    op = step["operations"][0]
    d = artifact_digest(inside(p, rel, must_exist=False), op)
    if not d:
        raise JobError("İşlem kullanılabilir çıktı üretmedi: " + rel)
    receipt = receipt_path(p, step, rel)
    receipt.parent.mkdir(parents=True, exist_ok=True)
    write_json(receipt, {"job": job["id"], "step": digest(step), "operation": op,
                         "output": rel, "sha256": d})


def complete(project, job, step, artifact):
    from production_run import inside, read_json
    candidate = inside(project, artifact, must_exist=False)
    op = step["operations"][0]
    d = artifact_digest(candidate, op)
    if not d:
        return False
    if op == "plan":
        expected = {k: step[k] for k in ("goal", "method", "decisions", "reason")}
        try:
            return read_json(candidate) == expected
        except (OSError, ValueError):
            return False
    if "@" in op or op.startswith("creative:"):
        try:
            receipt = read_json(receipt_path(project, step, artifact))
            return receipt == {"job": job["id"], "step": digest(step), "operation": op,
                               "output": artifact, "sha256": d}
        except (OSError, ValueError):
            return False
    # Native and research tasks retain their specific executor checks.
    # A present file is not proof of subjective quality.
    if candidate.suffix.lower() == ".json" and candidate.is_file():
        try:
            return bool(read_json(candidate))
        except (OSError, ValueError):
            return False
    return True


def allowed(project, job, operation, operator=None, output=None):
    plan = load_plan(project, job)
    if not plan:
        return None
    from production_run import JobError
    p = Path(project)
    by_id = {step["id"]: step for step in plan["steps"]}
    requested = operation + ("@" + operator if operator else "")
    normalized = str(output).replace("\\", "/") if output is not None else None
    steps = [s for s in plan["steps"] if requested in s["operations"]
             and (normalized is None or normalized in s["outputs"])]
    if not steps:
        raise JobError("İşlem, seçilen operatör veya çıktı kilitli yol haritasında yok: " + requested)

    def missing(step, visited):
        for dep in step["dependsOn"]:
            if dep in visited:
                continue
            visited.add(dep)
            previous = by_id[dep]
            for artifact in previous["outputs"]:
                if not complete(p, job, previous, artifact):
                    return artifact
            result = missing(previous, visited)
            if result:
                return result
        return None

    for step in steps:
        problem = missing(step, set())
        if not problem:
            return step
    raise JobError("Yol haritası bağımlılığı tamamlanmadı veya güncel kanıtı yok: " + str(problem))
