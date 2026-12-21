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


def operations(step):
    return list(step["operations"]) + [f["operation"] for f in step.get("fallbacks", [])]


def failure_path(project, step, operation):
    return Path(project) / "parts" / ".receipts" / ("roadmap-failed-" + digest([step["id"], operation]) + ".json")


def failure(project, job, step, operation):
    from production_run import read_json
    try:
        data = read_json(failure_path(project, step, operation))
        if data.get("job") == job["id"] and data.get("step") == digest(step) and data.get("operation") == operation:
            return data
    except (OSError, ValueError, TypeError):
        pass
    return None


def record_failure(project, job, step, operation, request, exc):
    if not step or operation not in operations(step):
        return
    from production_run import JobError, write_json
    file = failure_path(project, step, operation)
    file.parent.mkdir(parents=True, exist_ok=True)
    # Raw command lines, provider responses and credentials are never logged.
    write_json(file, {"job": job["id"], "step": digest(step), "operation": operation,
                      "request": digest({k:v for k,v in request.items() if k != "id"}),
                      "error": str(exc)[:300] if isinstance(exc, JobError) else type(exc).__name__})


def eligible(project, job, step, candidates=None):
    # A corrected primary attempt is permitted. Later approved alternatives
    # become eligible after preceding attempts failed or are unavailable.
    available = None if candidates is None else {c["id"]: c.get("available", True) for c in candidates}
    result = []
    for op in operations(step):
        ident = op.split("@", 1)[-1]
        absent = available is not None and not available.get(ident, False)
        if not absent:
            result.append(op)
        if not absent and not failure(project, job, step, op):
            break
    return result


def candidates_for(project, job, request, candidates):
    if not job.get("projectForm") or not (Path(project) / "roadmap.lock.json").is_file():
        return candidates
    from production_run import JobError
    plan = load_plan(project, job)
    operation, output = request.get("operation"), output_for(request)
    output = str(output).replace("\\", "/") if output is not None else None
    matched = [step for step in plan["steps"] if (output is None or output in step["outputs"])
               and any(op.startswith(str(operation) + "@") for op in operations(step))]
    if not matched:
        raise JobError("İşlem veya çıktı kilitli yol haritasında yok: " + str(operation))
    choices = list(dict.fromkeys(op.split("@", 1)[1] for step in matched
               for op in eligible(project, job, step, candidates) if op.startswith(str(operation) + "@")))
    by_id = {c["id"]: c for c in candidates}
    return [by_id[ident] for ident in choices if ident in by_id]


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


def remember(project, job, step, output, result, operator=None):
    if not step or result.get("ok") is not True or result.get("pending"):
        return
    from production_run import JobError, inside, write_json
    p = Path(project)
    rel = str(output).replace("\\", "/")
    if rel not in step["outputs"]:
        raise JobError("Gerçek çıktı onaylı işlemle uyuşmuyor: " + rel)
    op = operator or step["operations"][0]
    if op not in operations(step):
        raise JobError("Çıktı onaylı operatörle üretilmedi.")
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
            actual = receipt.get("operation")
            return actual in operations(step) and receipt == {"job": job["id"], "step": digest(step), "operation": actual,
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
    steps = [s for s in plan["steps"] if requested in operations(s)
             and (normalized is None or normalized in s["outputs"])]
    if steps and all(requested not in s["operations"] for s in steps):
        from work_units import catalog
        inventory = catalog()
        steps = [s for s in steps if requested in eligible(project, job, s, inventory)]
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

def progress(project, job):
    """Describe real completed, ready and dependent work without invoking a model."""
    plan = load_plan(project, job)
    if not plan:
        return {"completed": [], "ready": [], "waiting": []}
    steps = plan["steps"]
    by_id = {s["id"]: s for s in steps}
    own = {s["id"]: all(complete(project, job, s, output) for output in s["outputs"]) for s in steps}
    done = set()
    def finished(ident):
        if ident in done:
            return True
        if not own[ident] or not all(finished(d) for d in by_id[ident]["dependsOn"]):
            return False
        done.add(ident)
        return True
    for s in steps:
        finished(s["id"])
    ready, waiting = [], []
    for s in steps:
        if s["id"] in done:
            continue
        dependencies = [d for d in s["dependsOn"] if d not in done]
        item = {"id": s["id"], "operations": operations(s), "dependsOn": dependencies,
                "outputs": s["outputs"], "failed": [f for op in operations(s) if (f := failure(project, job, s, op))]}
        (waiting if dependencies else ready).append(item)
    return {"completed": sorted(done), "ready": ready, "waiting": waiting}
