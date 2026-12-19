"""Read only owner-approved no-extra-cost evidence. No billing calls.

The evidence is a local record of verified account settings, not a guarantee
from a provider API. Fail closed if absent, expired or not operation-specific.
"""
import datetime as dt
import json
import os
from pathlib import Path


def require_no_extra_cost(provider: str, operation: str) -> None:
    path = Path(os.environ.get("GENSTUDIO_COST_EVIDENCE_FILE") or Path.home() / ".genstudio" / "verified-costs.json").expanduser()
    now = dt.datetime.now(dt.timezone.utc)
    try:
        data = json.loads(path.read_text(encoding="utf-8"))
        if data.get("schemaVersion") == 1:
            for r in data.get("records", []):
                if (r.get("provider") != provider or r.get("operation") != operation
                        or r.get("noExtraCharge") is not True
                        or r.get("overageDisabled") is not True
                        or r.get("userApproved") is not True
                        or not isinstance(r.get("evidence"), str) or not r["evidence"].strip()):
                    continue
                verified = dt.datetime.fromisoformat(r["verifiedAt"].replace("Z", "+00:00"))
                until = dt.datetime.fromisoformat(r["validUntil"].replace("Z", "+00:00"))
                if verified <= now < until and until - verified <= dt.timedelta(days=31):
                    return
    except (OSError, ValueError, KeyError, TypeError, AttributeError):
        pass
    raise RuntimeError(
        f"GenStudio: {provider}/{operation} için doğrulanmış ek-ücretsiz kullanım yok. "
        "API isteği gönderilmedi. Hesap/kota ve ücret aşımı koşulunu doğrula; "
        "mevcut abonelikte dahil olan veya yerel aracı değerlendir."
    )


def consume_voice_grant(project, model: str, text: str, style: str) -> dict:
    """Consume the one-call grant written by the real user-event controller.

    No CLI option or project-authored approval record grants paid access. The
    reservation remains consumed if the provider fails or times out.
    """
    import time
    import uuid
    root = Path(project).resolve()
    job = json.loads((root / "job.json").read_text(encoding="utf-8"))
    ident = str(uuid.UUID(job["id"]))
    folder = Path.home() / ".genstudio" / "voice-grants"
    record = folder / (ident + ".json")
    consumed = folder / (ident + ".used")
    try:
        grant = json.loads(record.read_text(encoding="utf-8"))
        if grant.get("schema") != 1 or grant.get("id") != ident or grant.get("workspace") != str(root) or grant.get("model") != model or model != "gemini-3.8-flash-tts":
            raise ValueError()
        import re
        if not re.fullmatch(r"[a-f0-9]{64}\.json", grant.get("sessionFile", "")):
            raise ValueError()
        active = json.loads((folder.parent / "sessions" / grant["sessionFile"]).read_text(encoding="utf-8"))["state"]["active"]
        if active.get("turnMode") != "work" or active.get("production", {}).get("id") != ident or active.get("production", {}).get("workspace") != str(root):
            raise ValueError()
        if not grant["createdAt"] <= time.time() * 1000 <= grant["expiresAt"] or grant["expiresAt"] - grant["createdAt"] > 86400000:
            raise ValueError()
        if not isinstance(grant["maxOutputTokens"], int) or not 1 <= grant["maxOutputTokens"] <= 4096 or len((text + style).encode("utf-8")) > min(grant["maxInputBytes"], 8192):
            raise ValueError()
        # O_EXCL: concurrent workers cannot spend the same one-call approval.
        fd = os.open(consumed, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600)
        with os.fdopen(fd, "w", encoding="utf-8") as f:
            json.dump({"reservedAt": time.time(), "model": model, "maxOutputTokens": grant["maxOutputTokens"]}, f)
        return grant
    except (OSError, ValueError, KeyError, TypeError, AttributeError) as e:
        raise RuntimeError("Bu görev için geçerli, kullanılmamış Gemini ses maliyeti onayı yok. API çağrısı yapılmadı.") from e


def consume_project_provider_grant(spec_path, provider: str) -> bool:
    """Use a real local controller task, never a spec-authored approval.
    A single paid reservation may be consumed for this provider/project.
    Remote callers without the controller state cannot use this path.
    """
    import re
    import uuid
    try:
        source = Path(spec_path).expanduser().resolve(strict=True)
        root = next((p for p in source.parents if (p / "job.json").is_file()), None)
        if root is None:
            return False
        job = json.loads((root / "job.json").read_text(encoding="utf-8"))
        ident = str(uuid.UUID(job["id"]))
        if job["workspace"] != str(root) or provider != "modal":
            return False
        base = Path.home() / ".genstudio"
        matches = []
        for file in (base / "sessions").glob("*.json"):
            if not re.fullmatch(r"[a-f0-9]{64}\.json", file.name):
                continue
            try:
                active = json.loads(file.read_text(encoding="utf-8"))["state"]["active"]
                production = active["production"]
                if (active.get("turnMode") == "work" and active.get("learningMode") != "review"
                        and provider in active.get("paidProviders", [])
                        and production.get("id") == ident and production.get("workspace") == str(root)
                        and active["request"]["text"] == job["brief"]):
                    matches.append(file)
            except (OSError, ValueError, KeyError, TypeError, AttributeError):
                continue
        if len(matches) != 1:
            return False
        folder = base / "paid-grants"
        folder.mkdir(parents=True, exist_ok=True, mode=0o700)
        fd = os.open(folder / (ident + "." + provider + ".used"), os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600)
        with os.fdopen(fd, "w", encoding="utf-8") as out:
            json.dump({"provider": provider, "job": ident, "session": matches[0].name}, out)
        return True
    except (OSError, ValueError, KeyError, TypeError, AttributeError):
        return False
