"""Run one GenStudio role through a configured local, already-authorized agent adapter.
The adapter takes request.json and a work directory. It never receives the other
role's credentials or the controller's signing key.
"""
from __future__ import annotations

import argparse
import hashlib
import http.client
import json
from pathlib import Path
import subprocess
import time
from urllib.parse import quote

from isolation import identity


def request(config, method, path, nonce=None, body=None, size=None, target=None):
    headers = {"Authorization": "Bearer " + config["token"]}
    if nonce:
        headers["X-Assignment"] = nonce
    if size is not None:
        headers["Content-Length"] = str(size)
    c = http.client.HTTPConnection("127.0.0.1", config["port"], timeout=7500)
    try:
        c.request(method, path, body=body, headers=headers)
        r = c.getresponse()
        if r.status != 200:
            raise RuntimeError(r.read(8192).decode("utf-8", errors="replace"))
        if target:
            with target.open("xb") as out:
                while chunk := r.read(1024 * 1024):
                    out.write(chunk)
            return None
        return json.loads(r.read())
    finally:
        c.close()


def file_hash(path):
    with path.open("rb") as f:
        return hashlib.file_digest(f, "sha256").hexdigest()


def run_assignment(config, assignment, workspace, adapter, timeout):
    nonce = assignment["nonce"]
    directory = workspace / assignment["job"] / (assignment["stage"] + "-" + str(assignment["attempt"]) + "-" + nonce)
    directory.mkdir(parents=True, exist_ok=False)
    inputs, outputs = directory / "inputs", directory / "outputs"
    inputs.mkdir()
    outputs.mkdir()
    try:
        for name, meta in assignment["inputs"].items():
            if Path(name).name != name:
                raise RuntimeError("invalid input name")
            dest = inputs / name
            request(config, "GET", "/input/" + quote(name), nonce, target=dest)
            if dest.stat().st_size != meta["bytes"] or file_hash(dest) != meta["sha256"]:
                raise RuntimeError("input integrity mismatch")
        task = directory / "request.json"
        task.write_text(json.dumps({**assignment, "library": config.get("library", "")}, ensure_ascii=False, indent=2), encoding="utf-8")
        # Adapter executable and arguments come from role operator config, never
        # from generated content. No shell expansion or controller-side execution.
        args = [x.replace("{request}", str(task)).replace("{workspace}", str(directory)) for x in adapter]
        result = subprocess.run(args, cwd=directory, timeout=timeout, stdin=subprocess.DEVNULL)
        if result.returncode != 0:
            raise RuntimeError("adapter failed: " + str(result.returncode))
        for name in assignment["expected"]:
            path = outputs / name
            if not path.is_file() or path.is_symlink():
                raise RuntimeError("required adapter output missing: " + name)
            with path.open("rb") as stream:
                request(config, "PUT", "/artifact/" + quote(name), nonce, body=stream, size=path.stat().st_size)
        request(config, "POST", "/submit", nonce, body=b"", size=0)
    except Exception as e:
        body = json.dumps({"reason": str(e)[:4000]}).encode("utf-8")
        try:
            request(config, "POST", "/blocked", nonce, body=body, size=len(body))
        except Exception:
            pass
        raise


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("--credentials", type=Path, default=Path(__file__).with_name("credentials.json"))
    p.add_argument("--workspace", type=Path, default=Path.home() / "GSWork")
    p.add_argument("--adapter", type=Path, required=True, help="JSON array of local adapter command arguments")
    p.add_argument("--timeout", type=int, default=7200)
    p.add_argument("--wait", type=int, default=14400)
    a = p.parse_args()
    config = json.loads(a.credentials.read_text(encoding="utf-8"))
    if config["identity"] != identity() or config["role"] not in ("producer", "reviewer"):
        raise SystemExit("worker must run under its provisioned OS account")
    adapter = json.loads(a.adapter.read_text(encoding="utf-8"))
    if not isinstance(adapter, list) or not adapter or not all(isinstance(x, str) and x for x in adapter):
        raise SystemExit("adapter must be a nonempty argument array")
    if not (1 <= a.timeout <= 7200 and 1 <= a.wait <= 86400):
        raise SystemExit("invalid worker time limit")
    deadline = time.monotonic() + a.wait
    connected = False
    while time.monotonic() < deadline:
        try:
            assignment = request(config, "GET", "/work")
            connected = True
        except (ConnectionError, OSError):
            if connected:
                return
            time.sleep(2)
            continue
        if assignment["status"] != "running":
            return
        if assignment["work"]:
            run_assignment(config, assignment, a.workspace.resolve(), adapter, a.timeout)
        else:
            time.sleep(2)


if __name__ == "__main__":
    main()
