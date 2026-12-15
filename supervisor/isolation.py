"""One-time provisioning of independent owner, producer, and reviewer identities."""
from __future__ import annotations

import argparse
import base64
import csv
import hashlib
import json
import os
from pathlib import Path
import secrets
import shutil
import stat
import subprocess
import sys
import zipfile


def check(ok, reason):
    if not ok:
        raise RuntimeError(reason)


def file_hash(path):
    with open(path, "rb") as stream:
        return hashlib.file_digest(stream, "sha256").hexdigest()


def ps(script, data=None):
    env = os.environ.copy()
    env["GS_SETUP_DATA"] = json.dumps(data or {}, ensure_ascii=True)
    command = base64.b64encode(("$ErrorActionPreference='Stop'; " + script).encode("utf-16-le")).decode("ascii")
    return subprocess.run(["powershell.exe", "-NoProfile", "-NonInteractive", "-EncodedCommand", command], env=env, check=True, capture_output=True, text=True, encoding="utf-8", errors="replace").stdout.strip()


def identity():
    if os.name != "nt":
        return str(os.getuid())
    out = subprocess.check_output(["whoami.exe", "/user", "/fo", "csv", "/nh"], text=True, encoding="utf-8", errors="replace")
    return next(csv.reader(out.splitlines()))[1]


def lookup(name):
    if os.name != "nt":
        import pwd
        return str(pwd.getpwnam(name).pw_uid)
    return ps("$d=$env:GS_SETUP_DATA|ConvertFrom-Json; $u=Get-LocalUser -Name $d.name; if(-not $u.Enabled){throw 'Account disabled'}; if((Get-LocalGroupMember -SID 'S-1-5-32-544' | ForEach-Object {$_.SID.Value}) -contains $u.SID.Value){throw 'Role account is administrator'}; $u.SID.Value", {"name": name})


def windows_acl(path, owner, readers, inherit, verify=False):
    data = {"path": str(path), "owner": owner, "readers": readers, "inherit": inherit}
    build = r'''
$d=$env:GS_SETUP_DATA|ConvertFrom-Json
$sid=[System.Security.Principal.SecurityIdentifier]::new($d.owner)
$sec=[System.Security.AccessControl.DirectorySecurity]::new()
$sec.SetOwner($sid)
$sec.SetAccessRuleProtection($true,$false)
$flags=if($d.inherit){[System.Security.AccessControl.InheritanceFlags]'ContainerInherit,ObjectInherit'}else{[System.Security.AccessControl.InheritanceFlags]::None}
$sec.AddAccessRule([System.Security.AccessControl.FileSystemAccessRule]::new($sid,'FullControl',$flags,'None','Allow'))
foreach($r in $d.readers){$sec.AddAccessRule([System.Security.AccessControl.FileSystemAccessRule]::new([System.Security.Principal.SecurityIdentifier]::new($r),'ReadAndExecute',$flags,'None','Allow'))}
'''
    if not verify:
        ps(build + "Set-Acl -LiteralPath $d.path -AclObject $sec", data)
    else:
        ps(build + r'''
$actual=Get-Acl -LiteralPath $d.path
$actualOwner=$actual.GetOwner([System.Security.Principal.SecurityIdentifier]).Value
if($actualOwner -ne $d.owner -or -not $actual.AreAccessRulesProtected){throw 'Unprotected supervisor directory'}
$expected=$sec.GetAccessRules($true,$true,[System.Security.Principal.SecurityIdentifier]) | ForEach-Object {"$($_.IdentityReference.Value)|$([int]$_.FileSystemRights)|$([int]$_.InheritanceFlags)|$([int]$_.PropagationFlags)|$($_.AccessControlType)"}
$observed=$actual.GetAccessRules($true,$true,[System.Security.Principal.SecurityIdentifier]) | ForEach-Object {"$($_.IdentityReference.Value)|$([int]$_.FileSystemRights)|$([int]$_.InheritanceFlags)|$([int]$_.PropagationFlags)|$($_.AccessControlType)"}
if(Compare-Object @($expected|Sort-Object) @($observed|Sort-Object)){throw 'Unexpected supervisor ACL'}
''', data)


def protect_dir(path, owner, readers=(), root=False):
    if os.name == "nt":
        windows_acl(path, owner, list(readers), not root)
    else:
        # POSIX role directories are assigned to a single role. The root is
        # traversable but not listable or writable by other accounts.
        uid = int(readers[0] if readers and not root else owner)
        os.chown(path, uid, -1)
        os.chmod(path, 0o711 if root else 0o700)


def protect_file(path, owner, reader=None):
    if os.name != "nt":
        os.chown(path, int(reader or owner), -1)
        os.chmod(path, 0o400 if reader else 0o600)


def assert_posix(path, uid, mode, directory=True):
    s = path.lstat()
    check(s.st_uid == int(uid) and (stat.S_ISDIR(s.st_mode) if directory else stat.S_ISREG(s.st_mode)) and stat.S_IMODE(s.st_mode) == mode, "unsafe permissions: " + str(path))


def assert_owner(root, executable):
    owner = identity()
    private = root / "private"
    if os.name == "nt":
        windows_acl(private, owner, [], True, verify=True)
    else:
        assert_posix(root, owner, 0o711)
        assert_posix(private, owner, 0o700)
        for name in ("config.json", "signing.key"):
            assert_posix(private / name, owner, 0o600, False)
    config = json.loads((private / "config.json").read_text(encoding="utf-8"))
    check(config["owner"] == owner and len({owner, *config["identities"].values()}) == 3, "owner/role identity separation missing")
    check(executable == (private / "code" / "supervisor" / "controller.py").resolve(), "run the protected installed controller, not a worker checkout")
    if os.name == "nt":
        windows_acl(root, owner, list(config["identities"].values()), False, verify=True)
        for role, uid in config["identities"].items():
            windows_acl(root / role, owner, [uid], True, verify=True)
    else:
        for role, uid in config["identities"].items():
            assert_posix(root / role, uid, 0o700)
    if os.name == "nt":
        windows_acl(root / "library", owner, list(config["identities"].values()), True, verify=True)
    else:
        assert_posix(root / "library", owner, 0o755)
    for name in ("ffmpeg", "ffprobe"):
        check(file_hash(config[name]) == config[name + "_sha256"], "trusted media binary changed: " + name)
    return config


def setup(root, producer, reviewer, owner_name, port, ffmpeg, ffprobe):
    check(not root.exists(), "supervisor root already exists; do not overwrite")
    owner = lookup(owner_name) if owner_name else identity()
    roles = {"producer": lookup(producer), "reviewer": lookup(reviewer)}
    check(len({owner, *roles.values()}) == 3, "use three distinct OS accounts")
    if os.name != "nt":
        check(os.getuid() == 0, "POSIX provisioning requires root to set separate ownership")
        check(all(int(uid) != 0 for uid in roles.values()), "worker accounts must not be root")
    else:
        check(owner == identity(), "run Windows setup under the trusted owner account")
    check(1024 <= port <= 65535, "invalid port")
    bins = {k: str(Path(v).resolve(strict=True)) for k, v in (("ffmpeg", ffmpeg), ("ffprobe", ffprobe))}
    repo = Path(__file__).resolve().parents[1]
    revision = subprocess.check_output(["git", "-C", str(repo), "rev-parse", "HEAD"], text=True).strip()
    root.mkdir(parents=True, mode=0o700)
    protect_dir(root, owner, list(roles.values()), root=True)
    private = root / "private"
    private.mkdir(mode=0o700)
    protect_dir(private, owner)
    archive = private / "source.zip"
    subprocess.run(["git", "-C", str(repo), "archive", "--format=zip", "--output", str(archive), revision], check=True)
    code = private / "code"
    with zipfile.ZipFile(archive) as z:
        z.extractall(code)
    archive.unlink()
    check((code / "supervisor" / "controller.py").is_file(), "commit lacks supervisor; commit/pull verified code first")
    if os.name != "nt":
        for folder, dirs, files in os.walk(code):
            os.chown(folder, int(owner), -1)
            for name in files:
                os.chown(Path(folder) / name, int(owner), -1)
    # Workers see only a read-only copy of the committed resources, never the
    # controller's private code/state. The user can change engines in a new
    # approved snapshot without changing the role protocol.
    library = root / "library"
    library.mkdir()
    if os.name == "nt":
        windows_acl(library, owner, list(roles.values()), True)
    else:
        os.chown(library, int(owner), -1)
        os.chmod(library, 0o755)
    shutil.copytree(code, library, dirs_exist_ok=True)
    if os.name != "nt":
        for folder, dirs, files in os.walk(library):
            os.chown(folder, int(owner), -1)
            os.chmod(folder, 0o755)
            for name in files:
                target = Path(folder) / name
                os.chown(target, int(owner), -1)
                os.chmod(target, 0o755 if target.stat().st_mode & 0o111 else 0o644)
    tokens = {role: secrets.token_hex(32) for role in roles}
    config = {"owner": owner, "identities": roles, "tokens": tokens, "port": port, "revision": revision, **bins}
    config.update({k + "_sha256": file_hash(v) for k, v in bins.items()})
    (private / "signing.key").write_bytes(secrets.token_bytes(32))
    (private / "config.json").write_text(json.dumps(config), encoding="utf-8")
    for name in ("signing.key", "config.json"):
        protect_file(private / name, owner)
    for role, uid in roles.items():
        directory = root / role
        directory.mkdir(mode=0o700)
        protect_dir(directory, owner, [uid])
        (directory / "credentials.json").write_text(json.dumps({"role": role, "identity": uid, "port": port, "token": tokens[role], "library": str(library)}), encoding="utf-8")
        for name in ("worker.py", "isolation.py"):
            shutil.copyfile(code / "supervisor" / name, directory / name)
        for name in ("credentials.json", "worker.py", "isolation.py"):
            protect_file(directory / name, owner, uid)
    print(json.dumps({"installed_revision": revision, "controller": str(code / "supervisor" / "controller.py"), "producer": str(root / "producer" / "worker.py"), "reviewer": str(root / "reviewer" / "worker.py")}, indent=2))


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("--root", type=Path, required=True)
    p.add_argument("--producer-user", required=True)
    p.add_argument("--reviewer-user", required=True)
    p.add_argument("--owner-user")
    p.add_argument("--port", type=int, default=8769)
    p.add_argument("--ffmpeg", default=shutil.which("ffmpeg"))
    p.add_argument("--ffprobe", default=shutil.which("ffprobe"))
    a = p.parse_args()
    check(a.ffmpeg and a.ffprobe, "trusted FFmpeg and FFprobe executables required")
    setup(a.root.resolve(), a.producer_user, a.reviewer_user, a.owner_user, a.port, a.ffmpeg, a.ffprobe)


if __name__ == "__main__":
    main()
