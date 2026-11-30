"""Portable project checkpoints. No accounts, network calls or AI APIs."""
import argparse
import hashlib
import json
import os
from pathlib import Path
import sys
import uuid


def fail(message):
    raise ValueError(message)


def digest(path):
    with path.open('rb') as stream:
        return hashlib.file_digest(stream, 'sha256').hexdigest()


def asset(root, name):
    relative = Path(name)
    if relative.is_absolute() or '..' in relative.parts or not relative.parts:
        fail(f'Invalid relative asset: {name}')
    if relative.parts[0] == 'project-state':
        fail('Checkpoint metadata cannot be an asset')
    path = (root / relative).resolve(strict=True)
    if not path.is_relative_to(root) or not path.is_file():
        fail(f'Invalid asset: {name}')
    return relative.as_posix(), path


def latest(root):
    states = {}
    for file in (root / 'project-state').glob('*.json'):
        item = json.loads(file.read_text(encoding='utf-8'))
        if item.get('schema') != 1 or item.get('id') != file.stem:
            fail(f'Invalid checkpoint: {file.name}')
        states[item['id']] = item
    if not states:
        return None
    parents = {x['parent'] for x in states.values() if x['parent'] is not None}
    if not parents.issubset(states):
        fail('Incomplete sync: checkpoint parent is missing')
    tips = set(states) - parents
    if len(tips) != 1:
        fail('Conflicting project histories; do not overwrite either version')
    item = states[tips.pop()]
    seen = set()
    cur = item
    while cur is not None:
        if cur['id'] in seen:
            fail('Invalid checkpoint chain')
        seen.add(cur['id'])
        cur = states[cur['parent']] if cur['parent'] is not None else None
    if len(seen) != len(states):
        fail('Conflicting project histories')
    return item


def verify(root, state):
    for name, expected in state['assets'].items():
        _, path = asset(root, name)
        if digest(path) != expected:
            fail(f'Asset changed or incomplete: {name}')


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('root', type=Path)
    sub = parser.add_subparsers(dest='command', required=True)
    save = sub.add_parser('checkpoint')
    save.add_argument('--type', required=True)
    save.add_argument('--done', required=True)
    save.add_argument('--next', required=True)
    save.add_argument('--file', action='append', default=[])
    save.add_argument('--parent', required=True, help='Latest checkpoint ID, or none for a new project')
    sub.add_parser('resume')
    args = parser.parse_args()
    root = args.root.resolve(strict=True)
    if not root.is_dir():
        fail('Project folder does not exist')
    previous = latest(root)
    if args.command == 'resume':
        if previous is None:
            fail('No checkpoint yet')
        verify(root, previous)
        print(json.dumps(previous, ensure_ascii=False, indent=2))
        return
    if args.parent != (previous['id'] if previous else 'none'):
        fail('Project advanced elsewhere; resume again before saving')
    if previous is not None:
        verify(root, previous)
    assets = dict(previous['assets']) if previous else {}
    for name in args.file:
        name, path = asset(root, name)
        checksum = digest(path)
        if name in assets and assets[name] != checksum:
            fail(f'Use a new versioned filename, never overwrite: {name}')
        assets[name] = checksum
    state = {'schema': 1, 'id': uuid.uuid4().hex,
             'parent': previous['id'] if previous else None,
             'type': args.type, 'done': args.done, 'next': args.next,
             'assets': assets}
    directory = root / 'project-state'
    directory.mkdir(exist_ok=True)
    temporary = directory / (state['id'] + '.tmp')
    with temporary.open('x', encoding='utf-8') as stream:
        json.dump(state, stream, ensure_ascii=False, indent=2)
        stream.flush()
        os.fsync(stream.fileno())
    temporary.rename(directory / (state['id'] + '.json'))
    print(state['id'])


if __name__ == '__main__':
    try:
        main()
    except (OSError, ValueError, KeyError, TypeError) as exc:
        print(f'GenStudio: {exc}', file=sys.stderr)
        sys.exit(1)
