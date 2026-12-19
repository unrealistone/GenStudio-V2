"""Compile objective source requirements into actual producer arguments.
No extra model call, approval, style template or end reviewer.
Wiki prose is data, not executable instructions.
"""
from pathlib import Path
import re
import shlex
import unicodedata
from urllib.parse import unquote

ROOT = Path(__file__).resolve().parents[1]
AUDIO_SKILL = ".agents/skills/genstudio-audio-edit/SKILL.md"


def audio_settings(root=ROOT):
    body = (Path(root) / AUDIO_SKILL).read_text(encoding="utf-8")
    loud = re.search(r"loudnorm` \(`?(-?\d+(?:\.\d+)?) LUFS`?, `?(-?\d+(?:\.\d+)?) dBTP`?\)", body)
    export = re.search(r"`(-c:a aac -b:a \d+k -ar \d+ -ac \d+)`", body)
    if not loud or not export:
        raise ValueError("Existing audio skill standard could not be resolved.")
    return {"lufs": loud.group(1), "peak": loud.group(2), "export": shlex.split(export.group(1))}


def terms(value):
    raw = str(value).casefold().replace("ı", "i")
    raw = "".join(c for c in unicodedata.normalize("NFKD", raw) if not unicodedata.combining(c))
    return {w for w in re.findall(r"[^\W_]+", raw) if len(w) >= 3}


def indexed_notes(index, brief, phase, *, exclude=(), limit=4):
    """Retrieve existing candidate notes from their indexed titles, not whole vault."""
    from managed_storage import safe_note
    if not isinstance(index, str) or not index:
        return []
    areas = {"script": ("metin", "anlatim", "hikaye", "senaryo"),
             "audio": ("ses", "tts", "audio", "miks"),
             "visual": ("motion", "gorsel", "tasarim", "animasyon", "kurgu", "sinematik", "3d")}
    if phase not in areas:
        return []
    wanted = terms(brief)
    hits = {}
    links = re.findall(r"\[\[[^\]\n]+\]\]|\[[^\]\n]*\]\([^\n)]+\)", index)
    for link in links:
        if link.startswith("[["):
            rel = link[2:-2].split("|", 1)[0].split("#", 1)[0].strip()
        else:
            rel = link.split("](", 1)[1][:-1].strip().strip("<>")
        rel = unquote(rel)
        if rel.startswith("./"):
            rel = rel[2:]
        if not rel.startswith("wiki/") and "/" in rel:
            rel = "wiki/" + rel
        if not rel.endswith(".md"):
            rel += ".md"
        try:
            note = safe_note(rel)
        except (ValueError, TypeError):
            continue
        if rel in exclude or note.name == "Dizin.md":
            continue
        if not set(areas[phase]) & terms(" ".join(note.parts[:-1])):
            continue
        overlap = terms(note.stem) & wanted
        if len(overlap) >= 2:
            hits[rel] = len(overlap)
    return sorted(hits, key=lambda rel: (-hits[rel], rel))[:limit]
