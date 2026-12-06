"""Read only owner-approved no-extra-cost evidence. No billing calls.

The evidence is a local record of verified account settings, not a guarantee
from a provider API. Fail closed if absent, expired or not operation-specific.
"""
import datetime as dt
import json
from pathlib import Path


def require_no_extra_cost(provider: str, operation: str) -> None:
    path = Path.home() / ".genstudio" / "verified-costs.json"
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
