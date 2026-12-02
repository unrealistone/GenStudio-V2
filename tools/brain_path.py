#!/usr/bin/env python3
"""Find the single existing AI Brain vault without creating or writing anything."""
import argparse
import os
import sys
from pathlib import Path

DRIVE_REL = Path("Drive'ım") / "Obsidian" / "AI Brain"
REQUIRED = ("AGENTS.md", "wiki/Dizin.md", "tools/wiki.py")

def resolve(root=None):
    configured = root or os.environ.get("GENSTUDIO_BRAIN_PATH")
    if configured:
        candidates = [Path(configured).expanduser()]
        if not candidates[0].is_absolute():
            raise ValueError("Use an absolute path to the existing AI Brain vault.")
    elif os.name == "nt":
        candidates = [Path(f"{letter}:/") / DRIVE_REL for letter in "CDEFGHIJKLMNOPQRSTUVWXYZ"]
    else:
        raise ValueError("No mounted vault configured. Set GENSTUDIO_BRAIN_PATH to the existing accessible vault.")
    found = {}
    for candidate in candidates:
        try:
            if candidate.is_dir() and all((candidate / name).is_file() for name in REQUIRED):
                resolved = candidate.resolve()
                found[os.path.normcase(str(resolved))] = resolved
        except OSError:
            continue
    if not found:
        raise ValueError("AI Brain not accessible or required files missing. Do not create a replacement vault.")
    if len(found) != 1:
        raise ValueError("Multiple vaults found. Set GENSTUDIO_BRAIN_PATH to the correct existing vault.")
    return next(iter(found.values()))

def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--root", help="Absolute path to the existing vault (optional)")
    args = parser.parse_args()
    try:
        print(resolve(args.root))
    except (ValueError, OSError) as exc:
        print(f"AI Brain: {exc}", file=sys.stderr)
        return 2
    return 0

if __name__ == "__main__":
    sys.exit(main())
