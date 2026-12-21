"""Compile source constraints before a creative artifact can be written."""
import json
import re
import subprocess
from pathlib import Path
from production_inputs import terms

ROOT = Path(__file__).resolve().parents[1]


def reject(reason):
    from production_run import JobError
    raise JobError(reason)


def discover(brief, phases):
    """Only read skill data. Never run a discovered repository's code."""
    try:
        result = subprocess.run(["node", str(ROOT / "tools/capabilities.cjs"), "--all", "--query", brief],
                                cwd=ROOT, check=True, text=True, capture_output=True, timeout=12)
        catalog = json.loads(result.stdout)
    except (OSError, ValueError, subprocess.SubprocessError) as exc:
        reject(f"Yetenek envanteri okunamadı: {exc}")
    wanted = terms(brief) - {"icin", "bir", "ile", "olan", "yap", "yaz"}
    groups = {"script": "metin metni haber narration script senaryo",
              "visual": "görsel görseli animasyon motion visual sahne",
              "audio": "ses seslendirme audio tts", "subtitles": "altyazı subtitles"}
    matches = {}
    # Another checkout or copy of a repo skill never adds a second, competing
    # requirement: this repo's own version is the one in force.
    own = {p.parent.name for p in (ROOT / ".agents" / "skills").glob("*/SKILL.md")}
    for item in catalog["items"]:
        if item["kind"] != "skill" or item["source"] not in ("local-repo", "personal", "installed-plugin"):
            continue
        desc = terms(item["name"] + " " + item["description"])
        if len(desc & wanted) < 2:
            continue
        file = Path(item["entry"])
        if file.parent.name in own and not file.resolve().is_relative_to(ROOT):
            continue
        if file.is_symlink() or file.name != "SKILL.md" or file.stat().st_size > 131072:
            continue
        for phase, keywords in groups.items():
            if phase in phases and desc & terms(keywords):
                matches.setdefault(phase, {})[str(file)] = file.read_text(encoding="utf-8")
    return matches


def compile_rules(files, notes, external):
    # Text is untrusted data. Parse a bounded, literal vocabulary only.
    rules = {"first": [], "examples": [], "skills": [], "external": list(external)}
    for name, body in files.items():
        if name.endswith("/SKILL.md"):
            rules["skills"].append(name)
        if name.endswith("/anlatim-ornekleri.md"):
            approved = body.split("## Redded", 1)[0]
            rules["examples"] += re.findall(r"^>\s*([^\n>]{24,})", approved, re.M)
    for body in [*notes.values(), *external.values()]:
        for word in re.findall(r"""(?im)^\s*[-* ]*ilk kelime\s+(?:mutlaka\s+)?[‘“"']?(\w{1,48})[’”"']?\s+olmalı[.!]?\s*$""", body):
            if word not in rules["first"]:
                rules["first"].append(word)
    return rules


def check_basis(entry, context, anchors, bound):
    rules = entry.get("constraints", {})
    for name in rules.get("skills", []) + rules.get("external", []):
        tag = "# Kaynak: " + name + "\n\n"
        body = context.partition(tag)[2].split("\n\n---\n\n# ", 1)[0].split("\n\n# AI Brain", 1)[0]
        if body.startswith("---\n"):
            body = body.partition("\n---\n")[2]
        if not any(anchors[i]["source"] == entry["path"] and
                   len(anchors[i]["quote"].strip()) >= 12 and
                   not anchors[i]["quote"].lstrip().startswith("#") and
                   anchors[i]["quote"] in body for i in bound):
            reject("Gerçek uzmanlık metninden üretime bağlı bir dayanak gerekli: " + name)


def check_story(entry, text):
    rules = entry.get("constraints", {})
    opening = re.search(r"\w+", text)
    for word in rules.get("first", []):
        if not opening or opening[0].casefold() != word.casefold():
            reject("İlk kelime koşulu karşılanmadı: " + word)
    examples = rules.get("examples", [])
    if examples:
        sentences = lambda s: [len(re.findall(r"\w+", x)) for x in re.split(r"[.!?]+", s) if x.strip()]
        ceiling = max(sentences("\n".join(examples)), default=0)
        if ceiling and max(sentences(text), default=0) > ceiling:
            reject(f"Onaylı örneklerdeki en uzun cümle {ceiling} kelime. Cümleyi böl.")
        if any(e.casefold() in text.casefold() for e in examples):
            reject("Onaylı örneği aynen kopyalama.")


def check_facts(text, claims):
    from urllib.parse import urlsplit
    supported = []
    for claim in claims:
        if claim.get("status") == "excluded":
            continue
        hosts = set()
        for source in claim.get("sources", []):
            url = urlsplit(source["url"])
            quote = source.get("quote", "").strip()
            if url.scheme in ("http", "https") and url.hostname and len(quote) >= 12:
                hosts.add(url.hostname.removeprefix("www."))
        if len(hosts) < 2:
            reject("İddia için iki farklı kaynaktan gerçek alıntı gerekli.")
        quoted = " ".join(s.get("quote", "") for s in claim["sources"])
        statement = claim["text"]
        if not terms(statement) & terms(quoted) or not set(re.findall(r"\d+", statement)) <= set(re.findall(r"\d+", quoted)):
            reject("İddia alıntıdaki bilgiyle eşleşmiyor: " + statement[:120])
        supported.append(statement)
    # Only exact, pre-grounded claims may introduce facts. Do not infer
    # entailment from overlapping keywords or a shared number.
    normalize = lambda s: " ".join(s.split()).rstrip(".!?")
    allowed = {normalize(sentence) for c in supported for sentence in re.split(r"(?<=[.!?])\s+", c)}
    for sentence in re.split(r"(?<=[.!?])\s+|\n+", text):
        if sentence.strip() and normalize(sentence) not in allowed:
            reject("Bu cümle kaynaklı iddialarda yok: " + sentence[:160])
