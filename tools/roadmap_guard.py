"""Execution-side enforcement for projects created from an approved form."""
from pathlib import Path
import hashlib
import json


def allowed(project, job, operation, operator=None, output=None):
    if not job.get("projectForm"):
        return None
    from production_run import JobError, read_json, inside
    p = Path(project)
    lock = p / "roadmap.lock.json"
    if not lock.is_file():
        raise JobError("Uzmanlık yol haritası kilitlenmeden üretim başlatılamaz.")
    plan = read_json(lock)
    expected = plan.get("sha256")
    body = {key: value for key, value in plan.items() if key != "sha256"}
    encoded = json.dumps(body, ensure_ascii=False, separators=(",", ":")).encode("utf-8")
    if hashlib.sha256(encoded).hexdigest() != expected:
        raise JobError("Kilitli yol haritası bütünlük kontrolünden geçmedi.")
    if plan.get("approval") != job.get("approvedForm"):
        raise JobError("Yol haritasının onaylı formu iş kaydıyla uyuşmuyor.")
    by_id = {step["id"]: step for step in plan["steps"]}
    requested = operation + ("@" + operator if operator else "")
    def matches(step):
        if requested not in step["operations"]:
            return False
        return output is None or str(output).replace("\\", "/") in step["outputs"]
    steps = [s for s in plan["steps"] if matches(s)]
    if not steps:
        raise JobError("İşlem, seçilen operatör veya çıktı kilitli yol haritasında yok: " + requested)
    def dependencies(step, visited):
        for dep in step["dependsOn"]:
            if dep in visited:
                continue
            visited.add(dep)
            preceding = by_id[dep]
            for artifact in preceding["outputs"]:
                candidate = inside(p, artifact, must_exist=False)
                if not candidate.exists() or candidate.is_file() and candidate.stat().st_size == 0:
                    return artifact
            missing = dependencies(preceding, visited)
            if missing:
                return missing
        return None
    for step in steps:
        missing = dependencies(step, set())
        if not missing:
            return step
    raise JobError("Yol haritası bağımlılığı tamamlanmadı: " + str(missing))
