"""Owner-only Windows launcher: register workers once, then run both on one GO.
The scheduler supplies the separate OS identities; no agent runs as owner.
"""
from __future__ import annotations

import argparse
import base64
from contextlib import contextmanager
import hashlib
import json
import os
from pathlib import Path
import subprocess
import sys

from controller import check_brief, has_go, read_json
from isolation import assert_owner, ps

ROLES = ('producer', 'reviewer')


def producer_command(engine, executable, entry=None):
    args = {
        'codex': ['exec', '--sandbox', 'workspace-write', '--skip-git-repo-check', '-'],
        'claude': ['-p', '--permission-mode', 'acceptEdits'],
        'antigravity': ['-p', '{prompt}'],
        'kimi': ['-p', '{prompt}'],
    }
    return [str(executable), *([str(entry)] if entry else []), *args[engine]]


def executable_path(path):
    p = Path(path)
    if not p.is_absolute() or p.suffix.lower() != '.exe':
        raise ValueError('Use an absolute native .exe path (not a shell/batch wrapper): ' + str(p))
    return str(p)


def task_specs(root, config, python, timeout=86400):
    prefix = 'GenStudio-' + hashlib.sha256(str(root).casefold().encode()).hexdigest()[:16]
    return {role: {'name': prefix + '-' + role, 'sid': config['identities'][role],
                   'execute': python, 'arguments': subprocess.list2cmdline([
                       str(root / role / 'worker.py'), '--adapter', str(root / role / 'adapter.json'),
                       '--wait', str(timeout)]), 'directory': str(root / role)} for role in ROLES}


# Task action and identity are verified before every launch, not merely by name.
VERIFY = r'''
$d=$env:GS_SETUP_DATA | ConvertFrom-Json
foreach($role in @('producer','reviewer')){
  $s=$d.$role; $t=Get-ScheduledTask -TaskName $s.name -TaskPath '\' -ErrorAction Stop
  $u=$t.Principal.UserId
  $sid=if($u -match '^S-1-'){ $u }else{ ([System.Security.Principal.NTAccount]::new($u)).Translate([System.Security.Principal.SecurityIdentifier]).Value }
  if($sid -ne $s.sid -or [string]$t.Principal.RunLevel -ne 'Limited' -or [string]$t.Principal.LogonType -ne 'Password' -or @($t.Actions).Count -ne 1 -or $t.Actions[0].Execute -ne $s.execute -or $t.Actions[0].Arguments -cne $s.arguments -or $t.Actions[0].WorkingDirectory -ne $s.directory -or [string]$t.State -ne 'Ready'){throw ('Worker task not ready or changed: '+$role)}
}
'''

REGISTER = r'''
$d=$env:GS_SETUP_DATA | ConvertFrom-Json
$created=@()
try {
  foreach($role in @('producer','reviewer')){
    $s=$d.$role
    if(Get-ScheduledTask -TaskName $s.name -TaskPath '\' -ErrorAction SilentlyContinue){throw ('Existing task: '+$s.name)}
  }
  foreach($role in @('producer','reviewer')){
    $s=$d.$role
    $account=([System.Security.Principal.SecurityIdentifier]::new($s.sid)).Translate([System.Security.Principal.NTAccount]).Value
    $secret=Read-Host ('Windows password for '+$account) -AsSecureString
    $credential=[System.Management.Automation.PSCredential]::new($account,$secret)
    $action=New-ScheduledTaskAction -Execute $s.execute -Argument $s.arguments -WorkingDirectory $s.directory
    $settings=New-ScheduledTaskSettingsSet -MultipleInstances IgnoreNew -ExecutionTimeLimit (New-TimeSpan -Hours 25) -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries
    Register-ScheduledTask -TaskName $s.name -TaskPath '\' -Action $action -Settings $settings -User $account -Password ($credential.GetNetworkCredential().Password) -RunLevel Limited -ErrorAction Stop | Out-Null
    $created+= $s.name
    $credential=$null; $secret.Dispose(); $secret=$null
  }
} catch {
  foreach($name in $created){Unregister-ScheduledTask -TaskName $name -TaskPath '\' -Confirm:$false -ErrorAction SilentlyContinue}
  throw
}
'''


def interactive_ps(script, data):
    env = os.environ.copy()
    env['GS_SETUP_DATA'] = json.dumps(data, ensure_ascii=True)
    code = base64.b64encode(("$ErrorActionPreference='Stop'; " + script).encode('utf-16-le')).decode('ascii')
    subprocess.run(['powershell.exe', '-NoProfile', '-EncodedCommand', code], env=env, check=True)


def register(root, config, args):
    if not sys.stdin.isatty():
        raise RuntimeError('One-time registration must run in the owner terminal')
    python = executable_path(args.worker_python)
    producer = executable_path(args.producer_exe)
    reviewer = executable_path(args.reviewer_exe) if args.reviewer_exe else None
    if args.producer_entry and not Path(args.producer_entry).is_absolute():
        raise ValueError("Producer entry must be an absolute path")
    if args.reviewer_entry and (not reviewer or not Path(args.reviewer_entry).is_absolute()):
        raise ValueError("Reviewer entry requires an absolute path and executable")
    if args.reviewer_adapter_json:
        review_adapter = read_json(Path(args.reviewer_adapter_json))
        if not isinstance(review_adapter, list) or not review_adapter or not all(isinstance(x, str) and x for x in review_adapter) or not any("{request}" in x for x in review_adapter):
            raise ValueError("Reviewer adapter must be a nonempty argument array including {request}")
        executable_path(review_adapter[0])
    else:
        review_adapter = None
    specs = task_specs(root, config, python)
    library = root / 'library' / 'supervisor' / 'agent_adapter.py'
    adapters = {
        root / 'producer' / 'cli.json': producer_command(args.engine, producer, args.producer_entry),
        root / 'producer' / 'adapter.json': [python, str(library), '--request', '{request}', 'generic', '--command-json', str(root / 'producer' / 'cli.json')],
        root / 'reviewer' / 'adapter.json': review_adapter or [python, str(library), '--request', '{request}', 'gemini-review', '--executable', reviewer, *(['--entry', args.reviewer_entry] if args.reviewer_entry else [])],
    }
    record = root / 'private' / 'launcher.json'
    if any(p.exists() for p in [*adapters, record]):
        raise RuntimeError('Existing launcher configuration; refusing overwrite')
    print('Confirm both role accounts use existing subscriptions, no paid API or credit overage, and have their required tools/auth configured.')
    if input('Type ONAYLA to register the two Windows worker tasks: ').strip() != 'ONAYLA':
        raise RuntimeError('Registration cancelled')
    written = []
    registered = False
    try:
        for path, value in adapters.items():
            with path.open('x', encoding='utf-8') as f:
                written.append(path)
                json.dump(value, f, ensure_ascii=False)
        interactive_ps(REGISTER, specs)
        registered = True
        ps(VERIFY, specs)
        with record.open('x', encoding='utf-8') as f:
            written.append(record)
            json.dump(specs, f)
    except BaseException:
        if registered:
            ps("$d=$env:GS_SETUP_DATA|ConvertFrom-Json; foreach($r in @('producer','reviewer')){Unregister-ScheduledTask -TaskName $d.$r.name -TaskPath '\\' -Confirm:$false -ErrorAction SilentlyContinue}", specs)
        for path in written:
            path.unlink(missing_ok=True)
        raise
    print('Worker tasks registered. Existing account login and media capability still require a live test.')


@contextmanager
def exclusive_launch(root):
    with (root / "private" / "launch.lock").open("a+b") as handle:
        handle.seek(0, os.SEEK_END)
        if handle.tell() == 0:
            handle.write(b"0")
            handle.flush()
        handle.seek(0)
        if os.name == "nt":
            import msvcrt
            msvcrt.locking(handle.fileno(), msvcrt.LK_NBLCK, 1)
        else:
            import fcntl
            fcntl.flock(handle, fcntl.LOCK_EX | fcntl.LOCK_NB)
        try:
            yield
        finally:
            handle.seek(0)
            if os.name == "nt":
                msvcrt.locking(handle.fileno(), msvcrt.LK_UNLCK, 1)
            else:
                fcntl.flock(handle, fcntl.LOCK_UN)


def launch(root, specs, brief, destination, message, timeout, *, scheduler=ps, runner=subprocess.run):
    if not has_go(message):
        raise RuntimeError('GO missing; no workers started')
    check_brief(read_json(brief))
    if destination.exists():
        raise RuntimeError('Destination already exists; refusing overwrite')
    if not 60 <= timeout <= 86400:
        raise ValueError('Invalid timeout')
    with exclusive_launch(root):
        return dispatch(root, specs, brief, destination, message, timeout, scheduler, runner)


def dispatch(root, specs, brief, destination, message, timeout, scheduler, runner):
    scheduler(VERIFY, specs)
    started = []
    try:
        for role in ROLES:
            name = specs[role]['name']
            scheduler("$d=$env:GS_SETUP_DATA|ConvertFrom-Json; Start-ScheduledTask -TaskName $d.name -TaskPath '\\'", {'name': name})
            started.append(name)
        code = root / 'private' / 'code' / 'supervisor' / 'controller.py'
        result = runner([sys.executable, str(code), '--root', str(root), 'run', '--brief', str(brief),
                         '--destination', str(destination), '--message=' + message, '--timeout', str(timeout)])
        return result.returncode
    finally:
        for name in reversed(started):
            try:
                scheduler("$d=$env:GS_SETUP_DATA|ConvertFrom-Json; $t=Get-ScheduledTask -TaskName $d.name -TaskPath '\\'; if([string]$t.State -eq 'Running'){Stop-ScheduledTask -InputObject $t}", {'name': name})
            except Exception as e:
                print('Could not stop worker task: ' + name + ': ' + str(e), file=sys.stderr)


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument('--root', type=Path, required=True)
    sub = p.add_subparsers(dest='action', required=True)
    r = sub.add_parser('register')
    r.add_argument('--engine', choices=['codex','claude','antigravity','kimi'], required=True)
    r.add_argument('--producer-exe', required=True)
    r.add_argument('--producer-entry', help='Optional absolute JS entry for node.exe')
    review = r.add_mutually_exclusive_group(required=True)
    review.add_argument('--reviewer-exe', help='Gemini CLI native executable or node.exe')
    review.add_argument('--reviewer-adapter-json', help='Owner-approved compatible multimodal adapter argument array')
    r.add_argument('--reviewer-entry', help='Optional absolute Gemini JS entry for node.exe')
    r.add_argument('--worker-python', default=sys.executable)
    run = sub.add_parser('run')
    run.add_argument('--brief', type=Path, required=True)
    run.add_argument('--destination', type=Path, required=True)
    run.add_argument('--timeout', type=int, default=14400)
    a = p.parse_args()
    if os.name != 'nt':
        raise SystemExit('Automatic scheduler launcher is Windows-only; use separate role workers on POSIX')
    root = a.root.resolve()
    code = root / 'private' / 'code' / 'supervisor'
    if Path(__file__).resolve() != (code / 'launch.py').resolve():
        raise SystemExit('Run the protected installed launcher, not a checkout')
    config = assert_owner(root, (code / 'controller.py').resolve())
    if a.action == 'register':
        register(root, config, a)
    else:
        if not sys.stdin.isatty():
            raise SystemExit('Start the job from the trusted owner terminal')
        brief, dest = a.brief.resolve(), a.destination.resolve()
        b = read_json(brief)
        check_brief(b)
        specs = read_json(root / 'private' / 'launcher.json')
        if specs != task_specs(root, config, specs['producer']['execute']):
            raise SystemExit('Worker configuration changed; refusing run')
        print(json.dumps(b, ensure_ascii=False, indent=2))
        print('Destination: ' + str(dest))
        message = input('GO: ')
        raise SystemExit(launch(root, specs, brief, dest, message, a.timeout))


if __name__ == '__main__':
    main()
