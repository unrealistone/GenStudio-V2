#!/usr/bin/env python3
"""GenStudio <-> Modal bridge client: Drive file transfer and Gemini TTS for cloud chats.

Cloud chats have no Drive token, rclone or Gemini key. The existing Modal
`genstudio-drive` secret holds the Drive access and the key sits in Drive
GenStudio/.env. This tool prepares the calls; the chat runs the printed snippet
through the Modal MCP (`modal_exec_python` / `modal_exec_bash`, environment
`genstudio`). Files travel shell <-> Modal volume with one-time URLs, so no
token is ever needed in the shell. Nothing here prints or stores a secret.

  guide                              short how-to for agents
  snippet ping                       Drive + Gemini auth check (free, no generation)
  snippet ls --src PATH [--depth N]  list a Drive folder (GenStudio/..., Obsidian/AI Brain/...)
  snippet cat --src PATH             read one Drive text file (secrets are never returned)
  snippet brain --query "..."        search AI Brain notes, best matches with their start
  snippet url --dir up|down --id ID  bash snippet that prints a one-time URL
  send --url URL --src DIR           upload a folder (tar.gz) to that URL
  fetch --url URL --dest DIR [--manifest result.json]
  put --project DIR                  stage + snippet to copy a project to Drive
  confirm --project DIR --result F   record Drive verification from the bridge result
"""
from __future__ import annotations
import argparse
import hashlib
import json
import os
import re
import subprocess
import sys
import tarfile
import tempfile
import uuid
from pathlib import Path

APP = "genstudio-cloud"
ENV = "genstudio"
VOLUME = "genstudio-jobs"
SKIP = {".git", "node_modules", "__pycache__", ".DS_Store"}


class BridgeError(RuntimeError):
    pass


def sha(path) -> str:
    h = hashlib.sha256()
    with open(path, "rb") as f:
        for chunk in iter(lambda: f.read(1 << 20), b""):
            h.update(chunk)
    return h.hexdigest()


def valid_id(value: str) -> str:
    if not re.fullmatch(r"[A-Za-z0-9_-]{6,64}", value or ""):
        raise BridgeError("Geçersiz aktarım kimliği.")
    return value


def call_snippet(req: dict) -> str:
    """Code for modal_exec_python; the result comes back behind GS-RESULT."""
    return ("import modal,json\n"
            f"r=modal.Function.from_name('{APP}','bridge',environment_name='{ENV}').remote(json.loads({json.dumps(req, ensure_ascii=False)!r}))\n"
            "raise SystemExit('GS-RESULT '+json.dumps(r,ensure_ascii=False,indent=2))\n")


def url_snippet(direction: str, ident: str) -> str:
    """Bash for modal_exec_bash: prints a 15-minute one-time URL for bridge/<in|out>/<id>."""
    if direction not in ("up", "down"):
        raise BridgeError("yön up veya down olmalı")
    kind, folder = ("upload", "in") if direction == "up" else ("download", "out")
    return (f"modal-volume-url {kind} --archive{' --create-if-missing' if direction == 'up' else ''} {VOLUME} /bridge/{folder}/{valid_id(ident)} "
            "2>&1 | sed 's/^/GS-RESULT /' >&2; exit 1")


def pack(src: Path) -> Path:
    src = Path(src).resolve()
    if not src.is_dir():
        raise BridgeError("Gönderilecek klasör yok.")
    out = Path(tempfile.mkdtemp(prefix="gs-bridge-")) / "payload.tar.gz"
    with tarfile.open(out, "w:gz") as tar:
        for p in sorted(src.rglob("*")):
            rel = p.relative_to(src)
            if p.is_file() and not p.is_symlink() and not (set(rel.parts) & SKIP):
                tar.add(p, arcname=rel.as_posix())
    return out


def _check_url(url: str) -> str:
    if not re.fullmatch(r"https://[A-Za-z0-9.-]+\.modal\.host/[A-Za-z0-9_-]+", url or ""):
        raise BridgeError("Yalnız Modal'ın tek kullanımlık bağlantısı kabul edilir.")
    return url


def send(url: str, src: Path) -> dict:
    payload = pack(src)
    r = subprocess.run(["curl", "-fsS", "-m", "600", "-X", "PUT", "--data-binary", f"@{payload}", _check_url(url)], capture_output=True, text=True)
    if r.returncode:
        raise BridgeError(f"Yükleme başarısız (curl {r.returncode}).")
    return {"ok": True, "bytes": payload.stat().st_size, "files": sum(1 for _ in Path(src).rglob("*") if _.is_file())}


def fetch(url: str, dest: Path, manifest=None) -> dict:
    dest = Path(dest).resolve()
    dest.mkdir(parents=True, exist_ok=True)
    tmp = Path(tempfile.mkdtemp(prefix="gs-bridge-")) / "payload.tar.gz"
    r = subprocess.run(["curl", "-fsS", "-m", "600", "-o", str(tmp), _check_url(url)], capture_output=True, text=True)
    if r.returncode:
        raise BridgeError(f"İndirme başarısız (curl {r.returncode}).")
    with tarfile.open(tmp, "r:*") as tar:
        tar.extractall(dest, filter="data")
    checked = []
    if manifest:
        for item in json.loads(Path(manifest).read_text(encoding="utf-8")).get("files", []):
            f = dest / item["path"]
            if not f.is_file() or sha(f) != item["sha256"]:
                raise BridgeError(f"Sağlama toplamı uyuşmuyor: {item['path']}")
            checked.append(item["path"])
    return {"ok": True, "dest": str(dest), "verified_files": checked}


def project_dest(project: Path) -> tuple[str, str]:
    job = json.loads((Path(project) / "job.json").read_text(encoding="utf-8"))
    folder = (job.get("transport") or {}).get("folder")
    if not folder or not re.fullmatch(r"[A-Za-z0-9._-]+", folder):
        raise BridgeError("Görev kaydında Drive proje klasörü yok.")
    return "GenStudio/Projects/" + folder, str(uuid.UUID(job["id"]))


def put(project: Path) -> dict:
    dest, ident = project_dest(project)
    return {"id": ident, "dest": dest, "request": {"op": "drive_put", "src": f"bridge/in/{ident}", "dest": dest},
            "steps": ["1. modal_exec_bash: `python tools/modal_bridge.py snippet url --dir up --id %s` çıktısını çalıştır, URL'yi al." % ident,
                      "2. `python tools/modal_bridge.py send --url <URL> --src %s`" % project,
                      "3. modal_exec_python: `python tools/modal_bridge.py snippet put --project %s` çıktısını çalıştır." % project,
                      "4. Sonucu bir dosyaya kaydet, `confirm --project ... --result <dosya>` ile geri okuma doğrulamasını işle."]}


def confirm(project: Path, result: Path) -> dict:
    """Mark Drive delivery verified only when the bridge result proves a verified, matching copy."""
    res = json.loads(Path(result).read_text(encoding="utf-8"))
    dest, _ = project_dest(project)
    receipt = Path(project) / "critic" / "job_delivery.json"
    if not receipt.is_file():
        raise BridgeError("Önce production_run finish ile teslim kaydı oluşmalı.")
    rec = json.loads(receipt.read_text(encoding="utf-8"))
    local = {"/".join(p.relative_to(project).parts): p for p in Path(project).rglob("*") if p.is_file() and not (set(p.relative_to(project).parts) & SKIP)}
    video = rec.get("video")
    sent = {f["path"]: f["sha256"] for f in res.get("files", [])}
    if not (res.get("ok") and res.get("verified") and res.get("dest") == dest and video in sent and video in local and sent[video] == sha(local[video])):
        raise BridgeError("Köprü sonucu bu videonun Drive'a doğrulanmış kopyasını kanıtlamıyor.")
    rec["driveVerified"] = True
    receipt.write_text(json.dumps(rec, ensure_ascii=False, indent=2), encoding="utf-8")
    return {"ok": True, "driveVerified": True, "dest": dest, "video_sha256": sent[video]}


# ---- Gemini TTS through the bridge (cost gate stays local, in production_run.voice) ----

def tts_request(text: str, voice: str, style: str, model: str, max_tokens: int, call_id: str | None = None) -> dict:
    call_id = call_id or str(uuid.uuid4())
    return {"op": "tts", "call_id": call_id, "text": text, "voice": voice, "style": style, "model": model,
            "max_tokens": max_tokens, "out": f"bridge/out/{call_id}/raw.wav"}


def accept_tts(raw_download: Path, manifest: Path, out_wav: Path) -> Path:
    """Verify the downloaded provider WAV against the bridge manifest, then normalize to the 48 kHz master input."""
    from tts_natural import normalize_wav
    res = json.loads(Path(manifest).read_text(encoding="utf-8"))
    entry = next((f for f in res.get("files", []) if f["path"] == "raw.wav"), None)
    if not res.get("ok") or not entry or not Path(raw_download).is_file() or sha(raw_download) != entry["sha256"]:
        raise BridgeError("Köprü ses çıktısı doğrulanamadı; ses kabul edilmedi.")
    with tempfile.TemporaryDirectory(prefix="gs-bridge-tts-") as tmp:
        return normalize_wav(str(raw_download), str(out_wav), tmp)


GUIDE = """GenStudio Modal köprüsü (bulut sohbetinde rclone/anahtar yokken)
Önkoşul: Modal MCP bağlı, ortam `genstudio`. Yeni OAuth/anahtar gerekmez; gizli bilgi yazdırılmaz.
1. Kontrol (ücretsiz): `python tools/modal_bridge.py snippet ping` -> çıktıyı modal_exec_python'a yapıştır.
   ok=true, drive_ok=true, gemini_http=200 beklenir.
2. Drive'a dosya: `put --project <klasör>` adımlarını izle (URL al -> send -> snippet put -> confirm).
3. Drive'dan dosya: `snippet get --src GenStudio/Projects/<klasör> --id <kimlik>` + `snippet url --dir down` + `fetch`.
4. Ses: production_run voice anahtar yoksa isteği hazırlar; köprü tek kullanımlık call_id ile en çok bir çağrı yapar.
5. Drive'da gezinme ve okuma (GenStudio/ ve Obsidian/AI Brain/ tamamı): `snippet ls --src <klasör> [--depth N]`, `snippet cat --src <dosya>`.
6. AI Brain'de konu arama: `snippet brain --query "<konu>"` -> en uygun notlar ve başları; tamamı için `snippet cat --src <yol>`.
Sonuç MCP'de `ok=false` görünebilir; GS-RESULT sonrasındaki JSON'daki ok alanına bak.
"""


def main(argv=None) -> int:
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    sub = p.add_subparsers(dest="cmd", required=True)
    sub.add_parser("guide")
    s = sub.add_parser("snippet")
    s.add_argument("what", choices=["ping", "url", "put", "get", "tts", "ls", "cat", "brain"])
    s.add_argument("--depth", type=int, default=1)
    s.add_argument("--query")
    s.add_argument("--dir", choices=["up", "down"])
    s.add_argument("--id")
    s.add_argument("--project")
    s.add_argument("--src")
    sd = sub.add_parser("send"); sd.add_argument("--url", required=True); sd.add_argument("--src", required=True)
    f = sub.add_parser("fetch"); f.add_argument("--url", required=True); f.add_argument("--dest", required=True); f.add_argument("--manifest")
    pu = sub.add_parser("put"); pu.add_argument("--project", required=True)
    c = sub.add_parser("confirm"); c.add_argument("--project", required=True); c.add_argument("--result", required=True)
    a = p.parse_args(argv)
    try:
        if a.cmd == "guide":
            print(GUIDE)
        elif a.cmd == "snippet":
            if a.what == "ping":
                print(call_snippet({"op": "ping"}))
            elif a.what == "ls":
                print(call_snippet({"op": "drive_ls", "path": a.src or "GenStudio", "depth": a.depth}))
            elif a.what == "cat":
                if not a.src:
                    raise BridgeError("--src gerekli")
                print(call_snippet({"op": "drive_cat", "path": a.src}))
            elif a.what == "brain":
                if not a.query:
                    raise BridgeError("--query gerekli")
                print(call_snippet({"op": "brain_search", "query": a.query}))
            elif a.what == "url":
                print(url_snippet(a.dir or "", a.id or ""))
            elif a.what == "put":
                print(call_snippet(put(Path(a.project))["request"]))
            elif a.what == "tts":
                print(call_snippet(json.loads((Path(a.project) / "audio" / "bridge_tts_request.json").read_text(encoding="utf-8"))["request"]))
            else:
                print(call_snippet({"op": "drive_get", "src": a.src, "dest": f"bridge/out/{valid_id(a.id)}"}))
        else:
            out = send(a.url, Path(a.src)) if a.cmd == "send" else fetch(a.url, Path(a.dest), a.manifest) if a.cmd == "fetch" \
                else put(Path(a.project)) if a.cmd == "put" else confirm(Path(a.project), Path(a.result))
            print(json.dumps(out, ensure_ascii=False))
        return 0
    except (BridgeError, OSError, ValueError, KeyError, tarfile.TarError, json.JSONDecodeError) as e:
        print(json.dumps({"ok": False, "error": str(e) if isinstance(e, BridgeError) else type(e).__name__}, ensure_ascii=False))
        return 1


if __name__ == "__main__":
    sys.exit(main())
