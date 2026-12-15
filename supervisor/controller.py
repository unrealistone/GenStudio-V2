"""GenStudio's independent release authority. Python standard library only.
Run under a trusted OS identity, not inside a production/review agent.
"""
from __future__ import annotations

import argparse
import hashlib
import hmac
import json
import math
import os
from pathlib import Path
import re
import secrets
import shutil
import subprocess
import sys
import tempfile
import threading
import time
import zipfile
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import urlsplit

ROLES = ("producer", "reviewer")
MAX_FILE = 2 * 1024**3
MAX_JSON = 2 * 1024**2
VIDEO = "video.mp4"
ARTIFACTS = {"plan": ("plan.json",), "script": ("script.txt",), "production": (VIDEO, "project.zip")}
CHECKS = {"plan": ("scope", "genre", "method", "cost", "research"),
          "script": ("scope", "facts", "narration", "reference"),
          "production": ("scope", "content", "visuals", "sync", "technical", "reference")}


class Denied(ValueError):
    pass


def require(condition, reason):
    if not condition:
        raise Denied(reason)


def canonical(value):
    return json.dumps(value, ensure_ascii=False, sort_keys=True, separators=(",", ":"), allow_nan=False).encode("utf-8")


def digest(path):
    h = hashlib.sha256()
    with path.open("rb") as stream:
        for chunk in iter(lambda: stream.read(1024 * 1024), b""):
            h.update(chunk)
    return h.hexdigest()


def atomic_json(path, data):
    temp = path.with_name("." + path.name + "." + secrets.token_hex(8))
    try:
        with temp.open("xb") as stream:
            stream.write(canonical(data) + b"\n")
            stream.flush()
            os.fsync(stream.fileno())
        os.replace(temp, path)
    finally:
        temp.unlink(missing_ok=True)


def read_json(path):
    require(path.stat().st_size <= MAX_JSON, "JSON too large")
    return json.loads(path.read_text(encoding="utf-8-sig"))


def has_go(message):
    if re.fullmatch(r"go[.!]?", message.strip(), re.I):
        return True
    text = re.sub(r'```[\s\S]*?(?:```|$)|`[^`\r\n]*`|"[^"\r\n]*"|“[^”\r\n]*”|‘[^’\r\n]*’|(^|[\s(])\'[^\'\r\n]*\'(?=$|[\s.,!?;:)])', " ", message)
    return bool(re.search(r"(?:^|[\s,.;:!?()])-go(?=$|[\s,.;:!?()])", text, re.I))


def check_brief(b):
    require(isinstance(b, dict), "brief must be an object")
    for field in ("scope", "genre", "brand"):
        require(isinstance(b.get(field), str) and b[field].strip(), "missing approved " + field)
    require(b.get("aspect") in ("16:9", "9:16", "1:1", "4:5"), "missing/invalid aspect")
    for field in ("voice", "audio", "research"):
        require(type(b.get(field)) is bool, "missing approved " + field)
    require(not b["voice"] or b["audio"], "voice requires audio")
    require(b.get("extra_cost") == 0 and type(b.get("extra_cost")) is int, "additional expenditure forbidden")
    require(type(b.get("max_attempts")) is int and 1 <= b["max_attempts"] <= 3, "max_attempts must be 1..3")
    require(isinstance(b.get("references", []), list) and all(isinstance(x, str) and x for x in b.get("references", [])), "invalid references")
    for field in ("min_seconds", "max_seconds"):
        require(type(b.get(field)) in (float, int) and math.isfinite(b[field]) and 0 < b[field] <= 7200, "invalid " + field)
    require(b["min_seconds"] <= b["max_seconds"], "invalid duration interval")


def check_plan(data, brief):
    require(isinstance(data, dict) and data.get("genre") == brief["genre"], "plan genre does not match approved brief")
    require(type(data.get("extra_cost")) is int and data["extra_cost"] == 0, "paid plan rejected")
    tools = data.get("tools")
    require(isinstance(tools, list) and tools, "method choices missing")
    for t in tools:
        require(isinstance(t, dict) and all(isinstance(t.get(k), str) and t[k].strip() for k in ("part", "tool", "why", "cost_basis")), "incomplete method/cost record")
        require(isinstance(t.get("alternatives"), list) and t["alternatives"] and all(isinstance(a, str) and a.strip() for a in t["alternatives"]), "alternatives missing")
    claims = data.get("claims", [])
    require(isinstance(claims, list), "invalid claims")
    if brief["research"]:
        require(claims, "required research missing")
    for c in claims:
        require(isinstance(c, dict) and isinstance(c.get("text"), str) and c["text"].strip(), "invalid claim")
        require(isinstance(c.get("sources"), list), "missing sources")
        hosts = set()
        for s in c["sources"]:
            require(isinstance(s, dict) and isinstance(s.get("url"), str) and isinstance(s.get("evidence"), str) and s["evidence"].strip(), "invalid source evidence")
            u = urlsplit(s["url"])
            require(u.scheme in ("http", "https") and u.hostname, "invalid source URL")
            hosts.add(u.hostname.lower().removeprefix("www."))
        require(len(hosts) >= 2, "claim needs two distinct source hosts")


def check_archive(path):
    with zipfile.ZipFile(path) as z:
        files = z.infolist()
        require(0 < len(files) <= 10000, "empty or excessive project archive")
        require(sum(i.file_size for i in files) <= 8 * MAX_FILE, "project archive too large")
        for i in files:
            parts = i.filename.replace("\\", "/").split("/")
            require(not i.filename.startswith(("/", "\\")) and ".." not in parts and not any(":" in p for p in parts), "unsafe project archive path")
            require((i.external_attr >> 16) & 0o170000 != 0o120000, "symlink in project archive")
        require(any(not i.is_dir() for i in files), "editable project archive empty")
        require(z.testzip() is None, "corrupt project archive")


def media_check(path, brief, ffmpeg, ffprobe):
    def run(binary, args, timeout):
        p = subprocess.run([str(binary), *args], capture_output=True, text=True, encoding="utf-8", errors="replace", timeout=timeout)
        require(p.returncode == 0, "media tool failed: " + p.stderr[-300:])
        return p
    p = run(ffprobe, ["-v", "error", "-protocol_whitelist", "file,pipe", "-f", "mov", "-show_entries", "stream=codec_type,width,height,sample_rate:format=duration", "-of", "json", str(path)], 30)
    d = json.loads(p.stdout)
    video = next((s for s in d.get("streams", []) if s.get("codec_type") == "video"), {})
    audio = next((s for s in d.get("streams", []) if s.get("codec_type") == "audio"), None)
    w, h = video.get("width", 0), video.get("height", 0)
    require(min(w, h) >= 1080, "video resolution below 1080p")
    a, b = (int(n) for n in brief["aspect"].split(":"))
    require(abs(w / h - a / b) <= 0.015, "wrong aspect ratio")
    duration = float(d["format"]["duration"])
    require(math.isfinite(duration) and brief["min_seconds"] <= duration <= brief["max_seconds"], "duration outside approved scope")
    result = {"width": w, "height": h, "duration": duration, "has_audio": bool(audio)}
    args = ["-nostdin", "-hide_banner", "-nostats", "-xerror", "-protocol_whitelist", "file,pipe", "-f", "mov", "-i", str(path), "-map", "0:v:0"]
    if brief["audio"]:
        require(audio and int(audio.get("sample_rate", 0)) == 48000, "48 kHz audio required")
        args += ["-map", "0:a:0", "-af", "loudnorm=I=-14:TP=-1.5:LRA=11:print_format=json"]
    elif audio:
        raise Denied("audio outside approved silent output")
    p = run(ffmpeg, args + ["-f", "null", "-"], min(7200, max(120, int(duration * 6))))
    if brief["audio"]:
        m = re.search(r'\{\s*"input_i"[\s\S]*?\}', p.stderr)
        require(m, "actual loudness measurement unavailable")
        levels = json.loads(m.group(0))
        lufs, peak = float(levels["input_i"]), float(levels["input_tp"])
        require(math.isfinite(lufs) and -16.5 <= lufs <= -12 and math.isfinite(peak) and peak <= -0.5, "actual audio levels outside limits")
        result.update(lufs=lufs, true_peak=peak)
    return result


class Job:
    def __init__(self, private, brief, message, destination, rules, route, ffmpeg, ffprobe):
        require(has_go(message), "GO missing; no job created")
        check_brief(brief)
        require(not destination.exists(), "release destination already exists; do not overwrite")
        self.id = secrets.token_hex(16)
        self.root = private / "jobs" / self.id
        self.root.mkdir(parents=True, mode=0o700)
        self.destination = destination
        self.sealed = private / "releases" / self.id
        self.brief = dict(brief)
        self.message = message
        self.references = {}
        for index, name in enumerate(brief.get("references", [])):
            source = Path(name).resolve(strict=True)
            require(source.is_file() and 0 < source.stat().st_size <= MAX_FILE, "reference missing or too large")
            suffix = source.suffix.lower()
            target = self.root / ("reference-" + str(index) + (suffix if re.fullmatch(r"\.[a-z0-9]{1,10}", suffix) else ".bin"))
            shutil.copyfile(source, target)
            self.references[target.name] = target
        self.brief["references"] = list(self.references)
        self.rules = rules
        self.route = route
        self.ffmpeg, self.ffprobe = ffmpeg, ffprobe
        self.stages = ["plan"] + (["script"] if brief["voice"] else []) + ["production"]
        self.index, self.attempt = 0, 1
        self.role, self.status = "producer", "running"
        self.connected_roles = set()
        self.accepted = {}
        self.hashes = {path: digest(path) for path in self.references.values()}
        self.history = []
        self.candidate = {}
        self.report = None
        self.metrics = None
        self.nonce = secrets.token_hex(16)
        self.lock = threading.RLock()
        self.key = (private / "signing.key").read_bytes()
        require(len(self.key) == 32, "invalid release key")
        self.save()

    @property
    def stage(self):
        return self.stages[self.index]

    def save(self):
        atomic_json(self.root / "state.json", {"job": self.id, "brief": self.brief, "status": self.status, "stage": self.stage, "attempt": self.attempt, "role": self.role, "history": self.history})

    def check(self, role, nonce):
        require(self.status == "running", "job is closed")
        require(role == self.role, "role is not authorized for this stage")
        require(isinstance(nonce, str) and hmac.compare_digest(nonce, self.nonce), "stale or invalid assignment")

    def inputs(self):
        return {**self.references, **self.accepted, **(self.candidate if self.role == "reviewer" else {})}

    def manifest(self):
        return {name: {"sha256": self.hashes[path], "bytes": path.stat().st_size} for name, path in sorted(self.inputs().items())}

    def assignment(self, role):
        if self.status != "running" or role != self.role:
            return {"status": self.status, "work": False}
        manifest = self.manifest()
        return {"status": self.status, "work": True, "job": self.id, "nonce": self.nonce, "role": role, "stage": self.stage, "attempt": self.attempt, "brief": self.brief, "user_message": self.message, "rules": self.rules, "route": self.route, "inputs": manifest, "input_sha256": hashlib.sha256(canonical({"job": self.id, "stage": self.stage, "attempt": self.attempt, "brief": self.brief, "inputs": manifest})).hexdigest(), "expected": list(ARTIFACTS[self.stage]) if role == "producer" else ["review.json"], "checks": self.required_checks(), "feedback": self.history[-1].get("issues", []) if self.history else []}

    def required_checks(self):
        return list(CHECKS[self.stage]) + (["narration"] if self.stage == "production" and self.brief["voice"] else [])

    def upload(self, role, nonce, name, stream, size):
        self.check(role, nonce)
        expected = ARTIFACTS[self.stage] if role == "producer" else ("review.json",)
        require(name in expected, "artifact name not allowed for role/stage")
        require(type(size) is int and 0 < size <= (MAX_JSON if name.endswith((".json", ".txt")) else MAX_FILE), "invalid artifact size")
        folder = self.root / (self.stage + "-" + str(self.attempt) + "-" + role)
        folder.mkdir(mode=0o700, exist_ok=True)
        target = folder / name
        require(not target.exists(), "artifact already submitted; immutable within attempt")
        temp = folder / (".upload-" + secrets.token_hex(8))
        try:
            with temp.open("xb") as out:
                left = size
                while left:
                    chunk = stream.read(min(left, 1024 * 1024))
                    require(chunk, "incomplete artifact upload")
                    out.write(chunk)
                    left -= len(chunk)
            os.replace(temp, target)
            self.hashes[target] = digest(target)
        finally:
            temp.unlink(missing_ok=True)
        if role == "producer":
            self.candidate[name] = target
        else:
            self.report = target

    def advance(self, role, nonce):
        self.check(role, nonce)
        if role == "producer":
            require(set(self.candidate) == set(ARTIFACTS[self.stage]), "required producer artifacts missing")
            try:
                if self.stage == "plan":
                    check_plan(read_json(self.candidate["plan.json"]), self.brief)
                elif self.stage == "script":
                    require(self.candidate["script.txt"].read_text(encoding="utf-8-sig").strip(), "empty script")
                else:
                    check_archive(self.candidate["project.zip"])
                    self.metrics = media_check(self.candidate[VIDEO], self.brief, self.ffmpeg, self.ffprobe)
            except Exception as e:
                self.retry(["Independent machine check: " + str(e)])
                return
            self.role = "reviewer"
        else:
            require(self.report is not None, "independent review missing")
            report = read_json(self.report)
            assignment = self.assignment("reviewer")
            require(all(digest(path) == self.hashes[path] for path in self.inputs().values()), "review inputs changed")
            require(isinstance(report, dict) and report.get("input_sha256") == assignment["input_sha256"], "review is not bound to current artifacts")
            verdict = report.get("verdict")
            require(verdict in ("PASS", "FAIL", "BLOCKED"), "invalid review verdict")
            issues = report.get("issues")
            require(isinstance(issues, list) and all(isinstance(i, str) and i.strip() for i in issues), "invalid issue list")
            if verdict != "PASS":
                require(issues, "failure needs reason")
                if verdict == "BLOCKED":
                    self.status = "blocked"
                    self.history.append({"stage": self.stage, "attempt": self.attempt, "issues": issues})
                else:
                    self.retry(issues)
                self.save()
                return
            require(not issues, "PASS with unresolved issues")
            checks = report.get("checks")
            require(isinstance(checks, dict) and set(checks) == set(self.required_checks()), "required independent checks missing")
            for key, value in checks.items():
                require(isinstance(value, dict) and value.get("verdict") == "PASS" and isinstance(value.get("evidence"), str) and len(value["evidence"].strip()) >= 12, "invalid independent check: " + key)
            if self.stage == "production":
                require(report.get("visual_mode") == "watched", "final video not directly watched")
                if self.brief["audio"]:
                    require(report.get("audio_mode") == "listened", "final audio not directly listened to")
                if self.references:
                    self.check_reference_review(report)
            self.history.append({"stage": self.stage, "attempt": self.attempt, "verdict": "PASS", "review_sha256": digest(self.report), "input_sha256": assignment["input_sha256"], "issues": []})
            self.accepted.update(self.candidate)
            if self.stage == "production":
                self.release()
                self.status = "released"
            else:
                self.index += 1
                self.attempt = 1
                self.role = "producer"
                self.candidate, self.report = {}, None
        self.nonce = secrets.token_hex(16)
        self.save()

    def check_reference_review(self, report):
        rows = report.get("reference_comparisons")
        require(isinstance(rows, list), "reference comparisons missing")
        for ref in self.references:
            for dim in (["content", "narration"] if self.brief["voice"] else ["content", "visuals"]):
                matches = [r for r in rows if isinstance(r, dict) and r.get("file") == ref and r.get("dimension") == dim and r.get("verdict") == "PASS"]
                require(len(matches) == 1, "missing reference comparison: " + ref + "/" + dim)
                examples = matches[0].get("examples")
                require(isinstance(examples, list) and len(examples) >= 2, "missing time-coded reference evidence")
                for e in examples:
                    require(isinstance(e, dict) and all(type(e.get(k)) in (float, int) and math.isfinite(e[k]) and e[k] >= 0 for k in ("reference_sec", "output_sec")) and e["output_sec"] <= self.metrics["duration"] and isinstance(e.get("evidence"), str) and len(e["evidence"].strip()) >= 12, "invalid reference evidence")

    def retry(self, issues):
        self.history.append({"stage": self.stage, "attempt": self.attempt, "issues": issues})
        self.candidate, self.report, self.metrics = {}, None, None
        if self.attempt >= self.brief["max_attempts"]:
            self.status = "blocked"
        else:
            self.attempt += 1
            self.role = "producer"
        self.nonce = secrets.token_hex(16)
        self.save()

    def release(self):
        # Files are already in supervisor-owned storage. The producer and reviewer
        # have no write access here; no path supplied by either is used as a target.
        require(not self.destination.exists(), "release destination changed")
        self.sealed.parent.mkdir(parents=True, exist_ok=True, mode=0o700)
        temp = Path(tempfile.mkdtemp(prefix=".genstudio-", dir=self.sealed.parent))
        try:
            for name, source in self.accepted.items():
                shutil.copyfile(source, temp / name)
                require(self.hashes[source] == digest(source) == digest(temp / name), "release copy mismatch")
            shutil.copyfile(self.report, temp / "review.json")
            payload = {"job": self.id, "brief": self.brief, "metrics": self.metrics, "history": self.history, "rules_sha256": hashlib.sha256(self.rules.encode("utf-8")).hexdigest(), "route_sha256": hashlib.sha256(canonical(self.route)).hexdigest(), "files": {p.name: digest(p) for p in temp.iterdir()}}
            signature = hmac.new(self.key, canonical(payload), hashlib.sha256).hexdigest()
            atomic_json(temp / "release.json", {"payload": payload, "hmac_sha256": signature})
            os.rename(temp, self.sealed)
        finally:
            if temp.exists():
                shutil.rmtree(temp)
        # The private signed copy remains authoritative even if a shared Drive
        # destination is later modified. Publishing is owner-only; never overwrite.
        self.destination.parent.mkdir(parents=True, exist_ok=True)
        published = Path(tempfile.mkdtemp(prefix=".genstudio-", dir=self.destination.parent))
        try:
            shutil.copytree(self.sealed, published, dirs_exist_ok=True)
            verify_release(self.root.parent.parent, published)
            require(not self.destination.exists(), "release destination changed")
            os.rename(published, self.destination)
        finally:
            if published.exists():
                shutil.rmtree(published)


def verify_release(private, destination):
    data = read_json(destination / "release.json")
    payload = data["payload"]
    expected = hmac.new((private / "signing.key").read_bytes(), canonical(payload), hashlib.sha256).hexdigest()
    require(hmac.compare_digest(expected, data["hmac_sha256"]), "release signature invalid")
    for name, value in payload["files"].items():
        require(Path(name).name == name and digest(destination / name) == value, "release artifact changed: " + name)
    return payload


def handler(job, tokens, require_ready=False):
    class Handler(BaseHTTPRequestHandler):
        def log_message(self, *args):
            pass

        def setup(self):
            super().setup()
            self.connection.settimeout(180)

        def role(self):
            header = self.headers.get("Authorization", "")
            for role, token in tokens.items():
                if hmac.compare_digest(header, "Bearer " + token):
                    return role
            raise Denied("unauthorized role")

        def respond(self, code, data):
            raw = canonical(data)
            self.send_response(code)
            self.send_header("Content-Type", "application/json")
            self.send_header("Content-Length", str(len(raw)))
            self.end_headers()
            self.wfile.write(raw)

        def action(self):
            try:
                role = self.role()
                target = urlsplit(self.path).path
                nonce = self.headers.get("X-Assignment")
                with job.lock:
                    if self.command == "GET" and target == "/work":
                        job.connected_roles.add(role)
                        if require_ready and job.connected_roles != set(ROLES):
                            self.respond(200, {"status": job.status, "work": False})
                        else:
                            self.respond(200, job.assignment(role))
                    elif self.command == "GET" and target.startswith("/input/"):
                        job.check(role, nonce)
                        name = target.removeprefix("/input/")
                        require(name in job.inputs(), "input not authorized")
                        source = job.inputs()[name]
                        self.send_response(200)
                        self.send_header("Content-Length", str(source.stat().st_size))
                        self.end_headers()
                        with source.open("rb") as stream:
                            shutil.copyfileobj(stream, self.wfile, 1024 * 1024)
                    elif self.command == "PUT" and target.startswith("/artifact/"):
                        job.upload(role, nonce, target.removeprefix("/artifact/"), self.rfile, int(self.headers.get("Content-Length", "-1")))
                        self.respond(200, {"ok": True})
                    elif self.command == "POST" and target == "/submit":
                        job.advance(role, nonce)
                        self.respond(200, {"status": job.status})
                    elif self.command == "POST" and target == "/blocked":
                        job.check(role, nonce)
                        size = int(self.headers.get("Content-Length", "-1"))
                        require(0 < size <= 8192, "invalid blocker")
                        detail = json.loads(self.rfile.read(size))
                        require(isinstance(detail.get("reason"), str) and detail["reason"].strip(), "blocker requires reason")
                        job.status = "blocked"
                        job.history.append({"stage": job.stage, "role": role, "issues": [detail["reason"]]})
                        job.save()
                        self.respond(200, {"status": job.status})
                    else:
                        self.respond(404, {"error": "unknown operation"})
            except (Denied, ValueError, KeyError, OSError, zipfile.BadZipFile) as e:
                self.respond(400, {"error": str(e)})
            except Exception as e:
                self.respond(500, {"error": "controller failed: " + type(e).__name__})

        do_GET = do_PUT = do_POST = action
    return Handler


def main():
    from isolation import assert_owner
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("--root", type=Path, required=True)
    sub = p.add_subparsers(dest="action", required=True)
    run = sub.add_parser("run")
    run.add_argument("--brief", type=Path, required=True)
    run.add_argument("--message", required=True)
    run.add_argument("--destination", type=Path, required=True)
    run.add_argument("--timeout", type=int, default=14400)
    verify = sub.add_parser("verify")
    verify.add_argument("--destination", type=Path, required=True)
    a = p.parse_args()
    if a.action == "run":
        require(has_go(a.message), "GO missing; no job created")
    root = a.root.resolve()
    config = assert_owner(root, Path(__file__).resolve())
    private = root / "private"
    if a.action == "verify":
        print(json.dumps(verify_release(private, a.destination.resolve()), ensure_ascii=False, indent=2))
        return
    require(60 <= a.timeout <= 86400, "invalid job timeout")
    brief = read_json(a.brief)
    check_brief(brief)
    repo = Path(__file__).resolve().parents[1]
    rules = (repo / "RULES.md").read_text(encoding="utf-8")
    route = subprocess.run([sys.executable, str(repo / "tools" / "route_project.py"), "--genre", brief["genre"], "--brand", brief["brand"], "--aspect", brief["aspect"], "--json"], capture_output=True, text=True, encoding="utf-8", timeout=60, check=True)
    job = Job(private, brief, a.message, a.destination.resolve(), rules, json.loads(route.stdout), Path(config["ffmpeg"]), Path(config["ffprobe"]))
    server = ThreadingHTTPServer(("127.0.0.1", config["port"]), handler(job, config["tokens"], require_ready=True))
    server.daemon_threads = True
    server.timeout = 1
    deadline = time.monotonic() + a.timeout
    readiness_deadline = time.monotonic() + 60
    print("GenStudio job", job.id, flush=True)
    try:
        while job.status == "running" and time.monotonic() < deadline:
            server.handle_request()
            with job.lock:
                if job.status == "running" and time.monotonic() >= readiness_deadline and job.connected_roles != set(ROLES):
                    job.status = "blocked"
                    job.history.append({"stage": job.stage, "issues": ["both independent workers did not connect within 60 seconds"]})
                    job.save()
        with job.lock:
            if job.status == "running":
                job.status = "blocked"
                job.history.append({"stage": job.stage, "issues": ["job timeout"]})
                job.save()
    except KeyboardInterrupt:
        with job.lock:
            if job.status == "running":
                job.status = "cancelled"
                job.save()
    finally:
        server.server_close()
    print(json.dumps({"status": job.status, "job": job.id, "destination": str(job.destination) if job.status == "released" else None}, ensure_ascii=False))
    if job.status != "released":
        raise SystemExit(1)


if __name__ == "__main__":
    try:
        main()
    except (Denied, OSError, ValueError, RuntimeError, subprocess.SubprocessError) as error:
        print("GenStudio: " + str(error), file=sys.stderr)
        raise SystemExit(1)
