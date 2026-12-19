#!/usr/bin/env python3
"""GenStudio Modal job controller (platform-independent, plain CLI).

The same command works from Claude, Codex, Antigravity, Kimi or any shell that
has a Modal token. Nothing here depends on MCP. Planning, routing and costing
never import `modal`, so they are testable offline.

Commands
  plan   <spec.json>      route + worst-case cost (no ledger write, no spend)
  submit <spec.json>      reserve budget in the central ledger, then spawn in cloud
  status <job_id>         settle a finished job (or report pending)
  reconcile               settle every finished job, expire stale reservations
  budget                  month spend vs soft cap / credit
  attest-cost             USER ONLY (own terminal): record the verified no-extra-cost evidence
  kill-all                emergency stop: block new jobs, cancel running calls
  resume                  lift the kill switch (user decision)
  deploy                  deploy modal_app/genstudio_cloud.py
  sync-code               upload tools/ + engine/ to the code volume
  mcp-snippet <cmd...>    print self-contained code for MCP-only agents (first use / deploy)
  mcp-loader  <cmd...>    print a SHORT loader that reads the controller from the code volume
  remote <cmd> [arg]      run plan/submit/status/reconcile/budget/kill-all in the CENTRAL gateway
                          (server-side controller; device needs only Modal auth)
  mcp-remote <cmd> [arg]  print a 4-line MCP snippet for the gateway (no controller code needed)

Cost safety: production jobs need user-attested no-extra-cost evidence (31 days)
or, in the local controller, a real task-specific paid provider grant. The remote
gateway cannot accept a caller-created approval. Short diagnostics are exempt. Every job gets a worst-case reservation, checked against the
monthly soft cap BEFORE anything is spawned. Unsettled reservations count at
full value, so the ledger can only over-count, never under-count.
"""
import argparse
import base64
import datetime as dt
import io
import json
import os
import sys
import uuid
import zlib
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
POLICY_PATH = ROOT / "modal_app" / "policy.json"
APP_NAME = "genstudio-cloud"
LEDGER_VOLUME = "genstudio-ledger"
CODE_VOLUME = "genstudio-code"
LEDGER_FILE = "ledger.json"
ACTIVE = ("reserved", "running")


class GuardError(Exception):
    """Refusal by the cost/route/safety guard. Nothing was spent."""


def load_policy(path=None):
    p = Path(path or os.environ.get("GENSTUDIO_MODAL_POLICY") or POLICY_PATH)
    with open(p, encoding="utf-8") as f:
        return json.load(f)


# ---------- routing and cost (pure) ----------

def route(spec, policy):
    """CPU/GPU is decided only by the job-kind table, never by the caller."""
    kind = spec.get("kind")
    kinds = policy["kinds"]
    if kind not in kinds:
        raise GuardError(f"Bilinmeyen is turu: {kind!r}. Izinli: {sorted(kinds)}")
    k = kinds[kind]
    if not k.get("implemented"):
        raise GuardError(f"'{kind}' henuz uygulanmadi (policy.json implemented=false).")
    if "resource" in spec and spec["resource"] != k["resource"]:
        raise GuardError(f"Kaynak is turu tarafindan belirlenir ({kind} -> {k['resource']}); elle degistirilemez.")
    req = spec.get("max_seconds", k["max_seconds"])
    if not isinstance(req, (int, float)) or isinstance(req, bool) or req <= 0:
        raise GuardError("max_seconds pozitif sayi olmali.")
    res = policy["resources"][k["resource"]]
    max_s = min(int(req), int(k["max_seconds"]), int(res["function_timeout_s"]))
    if max_s < 1:
        raise GuardError("max_seconds en az 1 olmali.")
    return {"kind": kind, "resource": k["resource"], "max_seconds": max_s,
            "reason": f"{kind} -> {k['resource']} (sabit kural tablosu)"}


def per_second_rate(resource_name, policy):
    r, res = policy["rates"], policy["resources"][resource_name]
    base = (res["cores"] * r["cpu_core_per_s"] + res["mem_gib"] * r["mem_gib_per_s"]) * r["uncertain_multiplier"]
    return base + (r["t4_per_s"] if res.get("gpu") == "T4" else 0.0)


def estimate(resource_name, max_seconds, policy):
    secs = max_seconds + policy["boot_overhead_seconds"]
    return round(secs * per_second_rate(resource_name, policy) * policy["reserve_margin"], 6)


def actual_cost(resource_name, elapsed_s, policy):
    secs = max(0.0, float(elapsed_s)) + policy["boot_overhead_seconds"]
    return round(secs * per_second_rate(resource_name, policy), 6)


# ---------- drive / path validation (pure) ----------

def safe_rel(path, what):
    if not isinstance(path, str) or not path.strip():
        raise GuardError(f"{what}: bos yol.")
    if path.startswith(("/", "\\", "~")) or "\\" in path or ":" in path or any(p in ("..", "") for p in path.split("/")):
        raise GuardError(f"{what}: guvensiz yol reddedildi: {path!r}")
    return path


def validate_drive(spec, policy):
    d = spec.get("drive")
    if not d:
        return
    if not isinstance(d, dict) or set(d) - {"pull", "push"}:
        raise GuardError("drive: yalniz 'pull' ve 'push' listeleri izinli.")
    prefixes = tuple(policy["drive"]["allowed_root_prefixes"])
    for side, remote_key, local_key in (("pull", "from", "to"), ("push", "to", "from")):
        for item in d.get(side, []):
            remote = safe_rel(item.get(remote_key), f"drive.{side}.{remote_key}")
            if not remote.startswith(prefixes):
                raise GuardError(f"Drive yolu yalniz {prefixes} altinda olabilir: {remote!r}")
            safe_rel(item.get(local_key), f"drive.{side}.{local_key}")


def validate_spec(spec, policy):
    if not isinstance(spec, dict):
        raise GuardError("Is tanimi JSON nesnesi olmali.")
    r = route(spec, policy)
    kind = spec["kind"]
    if kind in ("ffmpeg", "script_cpu", "script_gpu"):
        args = spec.get("args")
        if not isinstance(args, list) or not args or not all(isinstance(a, str) for a in args):
            raise GuardError(f"{kind}: args bos olmayan metin listesi olmali.")
    if kind == "ffmpeg":
        for a in spec["args"]:
            if "://" in a or a.startswith(("concat:", "file:", "pipe:", "/")) or ".." in a.split("/"):
                raise GuardError(f"ffmpeg arguman reddedildi: {a!r}")
    if kind in ("script_cpu", "script_gpu"):
        safe_rel(spec["args"][0], "script yolu")
    validate_drive(spec, policy)
    return r


# ---------- central ledger ----------

def month_of(now):
    return now.strftime("%Y-%m")


def evidence_valid(data, now):
    """User-attested 'no extra charge' evidence stored in the central ledger."""
    ev = data.get("cost_evidence")
    if not isinstance(ev, dict):
        return False
    try:
        v = dt.datetime.fromisoformat(ev["verifiedAt"])
        u = dt.datetime.fromisoformat(ev["validUntil"])
    except (KeyError, ValueError, TypeError):
        return False
    return (ev.get("provider") == "modal" and ev.get("noExtraCharge") is True
            and ev.get("overageDisabled") is True and ev.get("userApproved") is True
            and isinstance(ev.get("evidence"), str) and bool(ev["evidence"].strip())
            and v <= now < u and u - v <= dt.timedelta(days=31))


def new_ledger():
    return {"schema": 1, "version": 0, "killswitch": False, "entries": {}}


def entry_cost(e):
    """Settled -> actual; anything else -> full reservation (never under-count)."""
    if e["state"] in ("done", "failed") and e.get("actual_usd") is not None:
        return e["actual_usd"]
    return e["reserved_usd"]


def month_spent(data, now):
    m = month_of(now)
    return round(sum(entry_cost(e) for e in data["entries"].values() if e["month"] == m), 6)


def is_expired(e, now):
    return now.timestamp() > e["expires_at"]


def active_gpu(data, now):
    return [e for e in data["entries"].values()
            if e["state"] in ACTIVE and e["resource"] == "gpu_t4" and not is_expired(e, now)]


def reserve(data, spec, policy, now, *, task_paid=False):
    """Pure: returns the new entry or raises GuardError. Caller persists."""
    r = validate_spec(spec, policy)
    if data.get("killswitch"):
        raise GuardError("Kill switch acik: yeni is reddedildi (resume komutunu kullanici calistirir).")
    if not policy["kinds"][r["kind"]].get("diagnostic") and not evidence_valid(data, now) and not task_paid:
        raise GuardError("Maliyet kaniti yok veya suresi dolmus (31 gun). Kullanici kendi terminalinde "
                         "'python tools/modal_job.py attest-cost' calistirmali; ajan veya MCP onay veremez. "
                         "Yalniz kisa tani isleri (probe, gpu_probe) kanitsiz calisir.")
    est = estimate(r["resource"], r["max_seconds"], policy)
    if est > policy["per_job_cap_usd"]:
        raise GuardError(f"Is basina ust sinir asildi: tahmin {est} > {policy['per_job_cap_usd']} USD.")
    spent = month_spent(data, now)
    if spent + est > policy["monthly_soft_cap_usd"]:
        raise GuardError(f"Aylik yazilim siniri asilacak: harcanan/ayrilan {spent} + {est} > "
                         f"{policy['monthly_soft_cap_usd']} USD (kredi {policy['monthly_credit_usd']} USD).")
    if r["resource"] == "gpu_t4" and len(active_gpu(data, now)) >= policy["gpu_concurrency_limit"]:
        raise GuardError("Eszamanli GPU siniri dolu; once mevcut GPU isi bitmeli.")
    res = policy["resources"][r["resource"]]
    job_id = "gs-" + uuid.uuid4().hex[:12]
    return {
        "job_id": job_id, "kind": r["kind"], "resource": r["resource"], "max_seconds": r["max_seconds"],
        "reserved_usd": est, "actual_usd": None, "state": "reserved", "call_id": None,
        "month": month_of(now), "created_at": now.timestamp(),
        "expires_at": now.timestamp() + res["function_timeout_s"] + policy["boot_overhead_seconds"]
                      + policy["reservation_expiry_extra_seconds"],
    }


def settle(entry, result, policy):
    """Apply a cloud result dict to an entry (pure)."""
    if not (isinstance(result, dict) and result.get("status") in ("ok", "error", "timeout")):
        entry["state"], entry["actual_usd"] = "expired", None  # counted at full reservation
        return entry
    cost = actual_cost(entry["resource"], result.get("elapsed_s", entry["max_seconds"]), policy)
    entry["actual_usd"] = min(cost, entry["reserved_usd"])
    entry["state"] = "done" if result["status"] == "ok" else "failed"
    entry["result_status"] = result["status"]
    return entry


def prune(data, now):
    keep = {month_of(now - dt.timedelta(days=d)) for d in (0, 31, 62)}
    data["entries"] = {k: v for k, v in data["entries"].items() if v["month"] in keep}


class FileLedger:
    """Local JSON ledger: tests and offline fallback (not the shared one)."""

    def __init__(self, path):
        self.path = Path(path)

    def load(self, now):
        if not self.path.exists():
            return new_ledger()
        return json.loads(self.path.read_text(encoding="utf-8"))

    def save(self, data, expected_version):
        cur = self.load(None)
        if cur["version"] != expected_version:
            raise GuardError("Defter baska bir surec tarafindan degisti; yeniden dene.")
        data["version"] = expected_version + 1
        tmp = self.path.with_suffix(".tmp")
        tmp.write_text(json.dumps(data, indent=2), encoding="utf-8")
        tmp.replace(self.path)


class VolumeLedger:
    """Central ledger on a Modal Volume: readable from any device, PCs may be off."""

    def __init__(self):
        import modal
        self.vol = modal.Volume.from_name(LEDGER_VOLUME, create_if_missing=True)

    def load(self, now):
        try:
            self.vol.reload()
        except Exception:
            pass  # not mounted outside containers on some SDK versions
        try:
            raw = b"".join(self.vol.read_file(LEDGER_FILE))
        except Exception as e:
            if "not found" in str(e).lower() or e.__class__.__name__ in ("NotFoundError", "FileNotFoundError"):
                return new_ledger()
            raise
        return json.loads(raw.decode("utf-8"))

    def save(self, data, expected_version):
        cur = self.load(None)
        if cur["version"] != expected_version:
            raise GuardError("Defter baska bir cihaz tarafindan degisti; yeniden dene.")
        data["version"] = expected_version + 1
        with self.vol.batch_upload(force=True) as b:
            b.put_file(io.BytesIO(json.dumps(data, indent=2).encode("utf-8")), "/" + LEDGER_FILE)


def mutate(ledger, fn, now=None, retries=3):
    """Read-modify-write with a version check. fn(data, now) -> value."""
    last = None
    for _ in range(retries):
        now_ = now or dt.datetime.now(dt.timezone.utc)
        data = ledger.load(now_)
        v = data["version"]
        out = fn(data, now_)
        prune(data, now_)
        try:
            ledger.save(data, v)
            return out
        except GuardError as e:
            last = e
    raise last


# ---------- cloud calls ----------

def _fn(resource):
    import modal
    fn = modal.Function.from_name(APP_NAME, "run_gpu" if resource == "gpu_t4" else "run_cpu")
    fn.hydrate()  # fail before any reservation if the app is not deployed
    return fn


def _fetch_result(call_id):
    import modal
    try:
        return modal.FunctionCall.from_id(call_id).get(timeout=0)
    except TimeoutError:
        return None
    except Exception as e:
        name = e.__class__.__name__
        if name == "OutputExpiredError":
            return {"status": "expired"}
        if isinstance(e, (ConnectionError, OSError)) or any(s in name for s in ("Connection", "Network", "Auth")):
            raise
        return {"status": "error", "error": f"{name}: {e}"[:500]}  # remote crash; settled at full reservation


def _reconcile(data, now, policy, only=None):
    changed = []
    for e in data["entries"].values():
        if e["state"] not in ACTIVE or (only and e["job_id"] != only):
            continue
        res = _fetch_result(e["call_id"]) if e.get("call_id") else None
        if isinstance(res, dict) and res.get("status") == "error" and "elapsed_s" not in res:
            res["elapsed_s"] = e["max_seconds"]
        if res is not None:
            settle(e, res, policy)
            if isinstance(res, dict):
                e["result"] = {k: res.get(k) for k in ("status", "elapsed_s", "outputs", "stdout_tail", "stderr_tail", "error")}
            changed.append(e["job_id"])
        elif is_expired(e, now):
            e["state"] = "expired"
            changed.append(e["job_id"])
    return changed


# ---------- commands ----------

def _load_spec(path):
    return json.loads(Path(path).read_text(encoding="utf-8"))


def cmd_plan(args, ctx):
    spec = _load_spec(args.spec)
    r = validate_spec(spec, ctx["policy"])
    return {"ok": True, "route": r, "worst_case_usd": estimate(r["resource"], r["max_seconds"], ctx["policy"]),
            "note": "plan harcama yapmaz ve defteri yazmaz; submit ayni denetimi defterle yeniden yapar."}


def cmd_submit(args, ctx):
    policy, ledger = ctx["policy"], ctx["ledger"]()
    spec = _load_spec(args.spec)
    fn = _fn(validate_spec(spec, policy)["resource"])
    box = {}
    approval_consumed = False

    def do(data, now):
        nonlocal approval_consumed
        _reconcile(data, now, policy)  # free finished slots before the GPU check
        # A trusted local user-event grant can authorize this one priced job.
        # The remote gateway never accepts this boolean or a user-supplied grant.
        # All actual central spending/concurrency caps still apply.
        needs_grant = not policy["kinds"][validate_spec(spec, policy)["kind"]].get("diagnostic") and not evidence_valid(data, now)
        if needs_grant and not approval_consumed and not getattr(args, "ledger_file", None):
            from cost_guard import consume_project_provider_grant
            e = reserve(data, spec, policy, now, task_paid=True)
            approval_consumed = consume_project_provider_grant(args.spec, "modal")
            if not approval_consumed:
                e = reserve(data, spec, policy, now)  # original no-extra-cost check
        else:
            e = reserve(data, spec, policy, now, task_paid=approval_consumed)
        data["entries"][e["job_id"]] = e
        box["e"] = e
    mutate(ledger, do)
    e = box["e"]
    try:
        fc = fn.spawn(dict(spec, job_id=e["job_id"], max_seconds=e["max_seconds"]))
    except Exception as ex:
        # Spawn may have reached the server: keep the full reservation (expires by itself).
        raise GuardError(f"Bulut baslatma yaniti alinamadi; rezervasyon korunuyor, reconcile ile cozulur: {ex}")

    def run(data, now):
        data["entries"][e["job_id"]].update(state="running", call_id=fc.object_id)
    mutate(ledger, run)
    return {"ok": True, "job_id": e["job_id"], "call_id": fc.object_id, "resource": e["resource"],
            "reserved_usd": e["reserved_usd"], "max_seconds": e["max_seconds"],
            "note": "Is bulutta calisir; bilgisayar kapanabilir. Sonuc: status veya reconcile."}


def cmd_status(args, ctx):
    policy, ledger = ctx["policy"], ctx["ledger"]()
    box = {}

    def do(data, now):
        if args.job_id not in data["entries"]:
            raise GuardError(f"Is bulunamadi: {args.job_id}")
        _reconcile(data, now, policy, only=args.job_id)
        box["e"] = dict(data["entries"][args.job_id])
    mutate(ledger, do)
    return {"ok": True, "entry": box["e"]}


def cmd_reconcile(args, ctx):
    policy, ledger = ctx["policy"], ctx["ledger"]()
    box = {}

    def do(data, now):
        box["changed"] = _reconcile(data, now, policy)
        box["spent"] = month_spent(data, now)
    mutate(ledger, do)
    return {"ok": True, "settled_or_expired": box["changed"], "month_spent_usd": box["spent"]}


def cmd_budget(args, ctx):
    policy = ctx["policy"]
    now = dt.datetime.now(dt.timezone.utc)
    data = ctx["ledger"]().load(now)
    spent = month_spent(data, now)
    return {"ok": True, "month": month_of(now), "spent_or_reserved_usd": spent,
            "soft_cap_usd": policy["monthly_soft_cap_usd"], "credit_usd": policy["monthly_credit_usd"],
            "remaining_to_soft_cap_usd": round(policy["monthly_soft_cap_usd"] - spent, 6),
            "active_jobs": [e["job_id"] for e in data["entries"].values() if e["state"] in ACTIVE],
            "killswitch": data.get("killswitch", False),
            "cost_evidence_valid": evidence_valid(data, now)}


def cmd_kill_all(args, ctx):
    import modal
    box = {"cancelled": [], "errors": []}

    def do(data, now):
        data["killswitch"] = True
        for e in data["entries"].values():
            if e["state"] in ACTIVE:
                if e.get("call_id"):
                    try:
                        modal.FunctionCall.from_id(e["call_id"]).cancel(terminate_containers=True)
                        box["cancelled"].append(e["job_id"])
                    except Exception as ex:
                        box["errors"].append(f"{e['job_id']}: {ex}")
                e["state"] = "killed"  # full reservation stays counted
    mutate(ctx["ledger"](), do)
    return {"ok": not box["errors"], **box, "killswitch": True,
            "note": "Yeni isler engellendi. Kaldirmak icin kullanici 'resume' calistirir."}


ATTEST_LINES = (
    "Modal panelinde (Usage & Billing) Spend Limit 0 USD olmali; yalniz aylik ucretsiz kredi kullanilmali.",
    "Kart cekimi olmayacagini ve kredi disi harcama yapilamayacagini bizzat dogruladiysan onayla.",
    "Bu kayit 31 gun gecerlidir; hesap veya odeme kosulu degisirse yeniden dogrula.",
)


def cmd_attest_cost(args, ctx, tty=None, ask=input):
    """Only a human at a real terminal can attest; tool arguments are never evidence."""
    if tty is None:
        tty = sys.stdin.isatty() and sys.stdout.isatty()
    if not tty:
        raise GuardError("attest-cost yalniz kullanicinin kendi terminalinde (TTY) calisir; ajan, MCP veya betik onay veremez.")
    for line in ATTEST_LINES:
        print(line)
    if ask("Dogruladim ve kaydedilmesini onayliyorum (ONAYLA): ").strip() != "ONAYLA":
        return {"ok": True, "recorded": False}

    def do(data, now):
        data["cost_evidence"] = {
            "provider": "modal", "noExtraCharge": True, "overageDisabled": True, "userApproved": True,
            "evidence": "Kullanici terminalde Spend Limit=0 USD ve yalniz ucretsiz kredi kullanildigini dogruladigini onayladi.",
            "verifiedAt": now.isoformat(), "validUntil": (now + dt.timedelta(days=31)).isoformat()}
    mutate(ctx["ledger"](), do)
    return {"ok": True, "recorded": True, "valid_days": 31}


def cmd_resume(args, ctx):
    def do(data, now):
        data["killswitch"] = False
    mutate(ctx["ledger"](), do)
    return {"ok": True, "killswitch": False}


BOOT_FILES = ("tools/modal_job.py", "modal_app/genstudio_cloud.py", "modal_app/policy.json",
              "tools/tts_natural.py", "tools/env_loader.py", "tools/cost_guard.py")


def upload_boot(vol):
    """Store the controller on the code volume so MCP-only agents can load it with a short snippet."""
    with vol.batch_upload(force=True) as b:
        for rel in BOOT_FILES:
            b.put_file(str(ROOT / rel), "/_boot/" + rel)


def cmd_deploy(args, ctx):
    import modal
    sys.path.insert(0, str(ROOT / "modal_app"))
    import genstudio_cloud as g
    g.app.deploy(name=APP_NAME)
    upload_boot(modal.Volume.from_name(CODE_VOLUME, create_if_missing=True))
    return {"ok": True, "app": APP_NAME, "boot_uploaded": list(BOOT_FILES),
            "drive_secret_attached": True}


def cmd_sync_code(args, ctx):
    import modal
    vol = modal.Volume.from_name(CODE_VOLUME, create_if_missing=True)
    with vol.batch_upload(force=True) as b:
        for d in ("tools", "engine"):
            b.put_directory(str(ROOT / d), "/" + d)
    return {"ok": True, "volume": CODE_VOLUME, "uploaded": ["tools", "engine"]}


def build_snippet(cmd_argv):
    """Self-contained code for MCP-only agents (paste into modal_exec_python)."""
    files = {rel: (ROOT / rel).read_bytes() for rel in BOOT_FILES}
    blob = base64.b64encode(zlib.compress(json.dumps(
        {k: base64.b64encode(v).decode() for k, v in files.items()}).encode(), 9)).decode()
    return (
        "import base64,zlib,json,os,sys\n"
        f"B={blob!r}\n"
        "d=json.loads(zlib.decompress(base64.b64decode(B)))\n"
        "R='/tmp/gs'\n"
        "for k,v in d.items():\n"
        "    p=os.path.join(R,k); os.makedirs(os.path.dirname(p),exist_ok=True); open(p,'wb').write(base64.b64decode(v))\n"
        "sys.path.insert(0,os.path.join(R,'tools'))\n"
        "import modal_job\n"
        f"modal_job.main({list(cmd_argv)!r}, mcp=True)\n"
    )


def build_loader(cmd_argv):
    """Short MCP snippet: controller is read from the code volume (after one deploy)."""
    files = list(BOOT_FILES)
    return (
        "import modal,os,sys\n"
        "v=modal.Volume.from_name('genstudio-code')\n"
        f"for r in {files!r}:\n"
        "    p=os.path.join('/tmp/gs',r); os.makedirs(os.path.dirname(p),exist_ok=True)\n"
        "    open(p,'wb').write(b''.join(v.read_file('_boot/'+r)))\n"
        "sys.path.insert(0,'/tmp/gs/tools')\n"
        "import modal_job\n"
        f"modal_job.main({list(cmd_argv)!r}, mcp=True)\n"
    )


REMOTE_CMDS = ("plan", "submit", "status", "reconcile", "budget", "kill-all")


def build_req(cmd, arg=None):
    if cmd not in REMOTE_CMDS:
        raise GuardError(f"gateway komutu izinli degil: {cmd} (izinliler: {', '.join(REMOTE_CMDS)})")
    req = {"cmd": cmd}
    if cmd in ("plan", "submit"):
        if not arg:
            raise GuardError(f"{cmd} icin spec.json gerekli")
        req["spec"] = _load_spec(arg)
    elif cmd == "status":
        if not arg:
            raise GuardError("status icin job_id gerekli")
        req["job_id"] = arg
    return req


def cmd_remote(args, ctx):
    import modal
    req = build_req(args.rcmd, args.arg)
    fn = modal.Function.from_name(APP_NAME, "api")
    fn.hydrate()
    return fn.remote(req)


def build_remote_snippet(cmd, arg=None):
    req = build_req(cmd, arg)
    return ("import modal,json\n"
            f"r=modal.Function.from_name('{APP_NAME}','api').remote(json.loads({json.dumps(req, ensure_ascii=False)!r}))\n"
            "raise SystemExit('GS-RESULT '+json.dumps(r,ensure_ascii=False,indent=2))\n")


COMMANDS = {"remote": cmd_remote, "plan": cmd_plan, "submit": cmd_submit, "status": cmd_status, "reconcile": cmd_reconcile,
            "budget": cmd_budget, "attest-cost": cmd_attest_cost, "kill-all": cmd_kill_all, "resume": cmd_resume,
            "deploy": cmd_deploy, "sync-code": cmd_sync_code}


def emit(result, mcp, code=0):
    """Normal shells: JSON on stdout. The Modal MCP exec tools drop stdout AND
    stderr on success (measured), so MCP mode returns the JSON through the
    error channel behind a fixed marker. ok=false in the MCP envelope is
    expected there and does not mean the command failed."""
    text = json.dumps(result, ensure_ascii=False, indent=2)
    if mcp:
        raise SystemExit("GS-RESULT " + text)
    print(text)
    return code


def build_parser():
    ap = argparse.ArgumentParser(description="GenStudio Modal job controller")
    ap.add_argument("--ledger-file", help="yerel JSON defter (test/cevrimdisi); varsayilan merkezi Modal Volume")
    sub = ap.add_subparsers(dest="cmd", required=True)
    for n in ("plan", "submit"):
        sub.add_parser(n).add_argument("spec")
    sub.add_parser("status").add_argument("job_id")
    for n in ("reconcile", "budget", "attest-cost", "kill-all", "resume", "deploy", "sync-code"):
        sub.add_parser(n)
    for n in ("mcp-snippet", "mcp-loader"):
        sub.add_parser(n).add_argument("rest", nargs=argparse.REMAINDER)
    for n in ("remote", "mcp-remote"):
        sp = sub.add_parser(n)
        sp.add_argument("rcmd")
        sp.add_argument("arg", nargs="?")
    return ap


def main(argv=None, mcp=False):
    args = build_parser().parse_args(argv)
    if args.cmd in ("mcp-snippet", "mcp-loader"):
        print((build_snippet if args.cmd == "mcp-snippet" else build_loader)(args.rest))
        return 0
    if args.cmd == "mcp-remote":
        try:
            print(build_remote_snippet(args.rcmd, args.arg))
            return 0
        except GuardError as e:
            return emit({"ok": False, "refused": str(e)}, False, 2)
    ctx = {"policy": load_policy(),
           "ledger": (lambda: FileLedger(args.ledger_file)) if args.ledger_file else VolumeLedger}
    try:
        return emit(COMMANDS[args.cmd](args, ctx), mcp)
    except GuardError as e:
        return emit({"ok": False, "refused": str(e)}, mcp, 2)


if __name__ == "__main__":
    sys.exit(main())
