#!/usr/bin/env python3
"""GenStudio seslendirme metni kontrolü (mekanik kısım).

Kullanım:
  python tools/script_check.py <metin.txt> [--material material.md]
      Bir taslağı kontrol eder. Proje klasöründeyse sonucu critic/script_check-<ad>.json dosyasına yazar.
  python tools/script_check.py <metin.txt> --sha
      Metnin kontrolde kullanılan sha256 değerini yazar (doğruluk kaydı için).
  python tools/script_check.py <proje_klasörü> --final
      01_story_radio.json içindeki radio_cut_text metnini kontrol eder; script/material.md ve
      claims.json'ın varlığını, critic/okuma.json ve critic/dogruluk.json'ın aynı metne ait ve PASS olduğunu
      doğrular, critic/script_pass.json yazar.

Bu araç zevki ölçmez. Yalnız kodla yakalanabilen kalıpları, kaynakta olmayan sayıları, cümle
uzunluğunu ve süreyi denetler. Üslup kararı kullanıcıdadır; yol için
.agents/skills/genstudio-script/SKILL.md.
Exit 0 = geçti, 1 = geçmedi, 2 = kullanım hatası.
"""
import argparse
import hashlib
import json
import os
import re
import sys

WPM = 150  # Türkçe anlaşılır konuşma hızı (dakikada kelime), kaynak: references/kanitlar.md

# Tek görülmede düşüren kalıplar (küçük harfe çevrilmiş metinde aranır).
FAIL = [
    (r"sadece\b.{1,60}?\bdeğil,?\s+(aynı zamanda|ayrıca)", "olumsuz paralellik (sadece X değil, aynı zamanda Y)"),
    (r"yalnızca\b.{1,60}?\b(değil|kalmay)", "olumsuz paralellik (yalnızca X değil)"),
    (r"\b\w+makla kalmay|\b\w+mekle kalmay", "olumsuz paralellik (X'mekle kalmayıp)"),
    (r"\bbu (sadece |yalnızca )?bir \w+ değil,", "olumsuz paralellik (bu bir X değil, Y)"),
    (r"dönüm noktas", "şişirme: dönüm noktası"),
    (r"çığır aç", "şişirme: çığır açan"),
    (r"devrim niteliğinde", "şişirme: devrim niteliğinde"),
    (r"oyunun kurallarını", "şişirme: oyunun kuralları"),
    (r"kritik (bir )?rol", "şişirme: kritik rol"),
    (r"yadsınamaz|inkâr edilemez|inkar edilemez", "şişirme: yadsınamaz"),
    (r"\bâdeta\b|\badeta\b", "şişirme: âdeta"),
    (r"derinlemesine", "şişirme: derinlemesine"),
    (r"söz konusu|bahsi geçen", "yazı dolgusu: söz konusu/bahsi geçen"),
    (r"bu bağlamda|bu doğrultuda|bu çerçevede", "yazı dolgusu: bu bağlamda"),
    (r"belirtmek gerek|unutulmamalı|vurgulamak gerek", "yazı dolgusu: belirtmek gerekir"),
    (r"\bsonuç olarak\b|\bözetle\b|özetlemek gerekirse", "özet kapanışı"),
    (r"bu videoda|hadi başlayalım|mesele şu ki|bakın ne olmuş", "anons cümlesi"),
    (r"işin (asıl )?(ilginç|tuhaf|garip|güzel) (tarafı|yanı|kısmı)", "anons: işin ilginç tarafı"),
    (r"düşünsenize|bana (tuhaf|garip|ilginç) gelen", "sahte tepki"),
    (r"inanılmaz ama gerçek|kemerlerinizi bağlayın|şok (eden|edici|olacaksınız)", "sahte gerilim"),
    (r"yorumlara yaz|abone ol|bir sonraki videoda|beğenmeyi unutma", "kanal artığı"),
    (r"uzmanlar(a göre| diyor| belirtiyor)|araştırmalar gösteriyor", "belirsiz otorite"),
    (r"günümüz(ün)?\s.{0,25}(dünya|çağ)|hızla değişen dünya", "klişe girizgâh"),
]

# Kümelenince sorun olan işaretler.
FLAG = {
    "iki_nokta": (r"[a-zçğıöşü]{2,}:\s+[a-zçğıöşü]", "iki noktayla açılış"),
    "tire": (r"\s[–—-]\s|—", "tire (seste duyulmaz)"),
    "parantez": (r"\(", "parantez (seste duyulmaz)"),
    "kendi_soru_cevap": (r"\?\s+[^.?!]{1,25}[.!]", "kendi sorup kendi cevaplama"),
}


def tr_lower(s: str) -> str:
    return s.replace("I", "ı").replace("İ", "i").lower()


def norm_text(s: str) -> str:
    return s.replace("\r\n", "\n").replace("\r", "\n").strip()


def text_sha(s: str) -> str:
    return hashlib.sha256(norm_text(s).encode("utf-8")).hexdigest()


def sentences(text: str) -> list[str]:
    parts = re.split(r"(?<=[.!?…])\s+|\n+", text)
    return [p.strip() for p in parts if re.search(r"\w", p)]


def words(s: str) -> list[str]:
    return re.findall(r"[\wçğıöşüÇĞİÖŞÜâîûÂÎÛ'’]+", s)


def numbers(s: str) -> set[str]:
    out = set()
    for m in re.findall(r"\d[\d.,]*", s):
        out.add(re.sub(r"[.,]+$", "", m).replace(",", ".").rstrip("."))
    return {n for n in out if n}


def evidential(sentence: str) -> bool:
    w = words(tr_lower(sentence))
    if not w:
        return False
    last = w[-1]
    return bool(re.search(r"(mış|miş|muş|müş)(lar|tır|tir|tur|tür|sın|sin|sun|sün|ım|im|um|üm|ız|iz|uz|üz)?$", last))


def check_text(text: str, material: str | None) -> dict:
    text = norm_text(text)
    low = tr_lower(text)
    sents = sentences(text)
    fails, flags = [], []
    for pat, label in FAIL:
        for m in re.finditer(pat, low):
            fails.append({"rule": label, "at": text[max(0, m.start() - 20): m.end() + 20]})
    flag_counts = {}
    for key, (pat, label) in FLAG.items():
        hits = [text[max(0, m.start() - 15): m.end() + 15] for m in re.finditer(pat, low)]
        if hits:
            flag_counts[key] = len(hits)
            flags.append({"rule": label, "count": len(hits), "examples": hits[:3]})
    lengths = [len(words(s)) for s in sents]
    for s, n in zip(sents, lengths):
        if n > 30:
            fails.append({"rule": "nefes yetmez: cümle 30 kelimeden uzun", "at": s})
        elif n > 22:
            flags.append({"rule": "uzun cümle (22+ kelime)", "count": 1, "examples": [s]})
    if len(sents) >= 3:
        ev = sum(evidential(s) for s in sents)
        if ev / len(sents) >= 0.6:
            fails.append({"rule": f"cümlelerin çoğu -mış ile bitiyor ({ev}/{len(sents)})", "at": ""})
    firsts = [tr_lower(words(s)[0]) if words(s) else "" for s in sents]
    for i in range(len(firsts) - 2):
        if firsts[i] and firsts[i] == firsts[i + 1] == firsts[i + 2]:
            flags.append({"rule": "art arda aynı kelimeyle başlayan cümleler", "count": 3, "examples": sents[i:i + 3]})
            break
    if len(lengths) >= 4:
        mean = sum(lengths) / len(lengths)
        var = sum((x - mean) ** 2 for x in lengths) / len(lengths)
        if mean and (var ** 0.5) / mean < 0.25:
            flags.append({"rule": "metronom: cümle uzunlukları neredeyse aynı", "count": 1, "examples": []})
    for key in ("iki_nokta", "kendi_soru_cevap"):
        if flag_counts.get(key, 0) >= 2:
            fails.append({"rule": FLAG[key][1] + " (2+ kez)", "at": ""})
    if material is not None:
        mat_nums = numbers(material)
        for n in sorted(numbers(text)):
            if n not in mat_nums:
                fails.append({"rule": "kaynakta (material.md) olmayan sayı", "at": n})
    wc = sum(lengths)
    return {
        "text_sha256": text_sha(text),
        "passed": not fails,
        "fails": fails,
        "flags": flags,
        "stats": {
            "sentences": len(sents),
            "words": wc,
            "estimated_seconds_at_150wpm": round(wc / WPM * 60, 1),
            "longest_sentence_words": max(lengths) if lengths else 0,
        },
    }


def source_hosts(claim: dict) -> set[str]:
    hosts = set()
    for s in claim.get("sources") or []:
        url = s.get("url", "") if isinstance(s, dict) else str(s)
        m = re.match(r"https?://(?:www\.)?([^/]+)", url)
        if m:
            hosts.add(m.group(1).lower())
    return hosts


def material_problems(material: str | None) -> list[str]:
    """Malzeme gerçekten kaynaktan çıkarılmış mı: olay, ayrıntılar ve kalp bölümleri dolu olmalı."""
    if material is None:
        return []
    heads = re.split(r"^#{2,3}\s+", material, flags=re.M)
    sections = {}
    for block in heads[1:]:
        title, _, body = block.partition("\n")
        sections[tr_lower(title)] = body.strip()
    problems = []
    for need, label, size, step in (("olay", "Olay", 20, 2), ("ayrıntı", "ayrıntılar", 20, 2),
                                    ("kalp", "Kalp", 20, 2), ("haber", "Haber", 80, 3)):
        hit = [b for t, b in sections.items() if need in t]
        if not hit or not any(len(b) >= size for b in hit):
            problems.append(f"material.md'de dolu bir '{label}' bölümü yok (adım {step})")
    if len(material) < 500:
        problems.append("material.md çok kısa; kaynaklar sonuna kadar okunup malzeme çıkarılmamış görünüyor (adım 2)")
    return problems


def find_project(path: str) -> str | None:
    d = os.path.abspath(path if os.path.isdir(path) else os.path.dirname(path))
    while True:
        if os.path.isfile(os.path.join(d, "plan.json")):
            return d
        parent = os.path.dirname(d)
        if parent == d:
            return None
        d = parent


def raw_read(path: str) -> str:
    with open(path, "r", encoding="utf-8-sig") as f:
        return f.read()


def read(path: str) -> str:
    text = raw_read(path)
    # 01_story_radio.json: check the spoken text itself, not the JSON wrapper.
    if path.lower().endswith(".json"):
        try:
            data = json.loads(text)
            if isinstance(data, dict) and isinstance(data.get("radio_cut_text"), str):
                return data["radio_cut_text"]
        except ValueError:
            pass
    return text


def write_json(path: str, data: dict) -> None:
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path, "w", encoding="utf-8") as f:
        json.dump(data, f, indent=2, ensure_ascii=False)


def evaluate_story(project: str, text: str, job: dict) -> dict:
    """Apply the existing objective writing/source rules before materializing text."""
    problems = []
    if not text.strip():
        problems.append("01_story_radio.json içinde radio_cut_text boş")
    mat_path = os.path.join(project, "script", "material.md")
    material = read(mat_path) if os.path.isfile(mat_path) else None
    if material is None:
        problems.append("script/material.md yok (adım 2: malzeme birincil kaynaktan çıkarılır)")
    result = check_text(text, material)
    duration = job.get("durationSeconds")
    if isinstance(duration, (int, float)) and duration > 0 and result["stats"]["estimated_seconds_at_150wpm"] > duration * 1.15:
        problems.append("Metin hedef süreye göre fazla uzun; ücretli ses çağrısından önce kısalt, sesi hızlandırma.")
    if not result["passed"]:
        problems.append("mekanik kontrol geçmedi: " + "; ".join(f["rule"] for f in result["fails"]))
    if not re.search(r"[\\/]Projects[\\/][^\\/]+$", project.rstrip("\\/")):
        problems.append("metin Drive'daki bir proje klasöründe değil (adım 0); geçici klasörde kontrol yöntemden geçmiş sayılmaz")
    problems.extend(material_problems(material))
    try:
        claims = json.loads(raw_read(os.path.join(project, "claims.json")))
        if not isinstance(claims, list) or not claims:
            problems.append("claims.json boş (adım 2: iddialar iki kaynakla kaydedilir)")
        else:
            live = [c for c in claims if isinstance(c, dict) and c.get("status") != "excluded"]
            weak = [i for i, c in enumerate(live) if len(source_hosts(c)) < 2]
            min_claims = 1 if isinstance(duration, (int, float)) and 0 < duration <= 45 else 3
            if len(live) < min_claims:
                problems.append(f"claims.json'da doğrulanmış iddia çok az ({len(live)}); malzeme kaynaktan çıkarılmamış görünüyor")
            if weak:
                problems.append(f"claims.json: iki bağımsız kaynağı olmayan iddialar {weak} (excluded değil)")
    except Exception:
        problems.append("claims.json yok veya okunamıyor (adım 2)")
    # Managed host binds real retrieved quotes during research and composes the actual story; no agent-authored PASS records.
    for name, step in (() if job.get("managed_host") else (("okuma", 7), ("dogruluk", 8))):
        rec_path = os.path.join(project, "critic", name + ".json")
        if not os.path.isfile(rec_path):
            problems.append(f"critic/{name}.json yok: ayrı ajanla {name} kontrolü yapılmadı (adım {step})")
            continue
        try:
            rec = json.loads(raw_read(rec_path))
        except Exception:
            rec = {}
        if str(rec.get("verdict", "")).upper() != "PASS":
            problems.append(f"{name} kontrolü PASS değil (adım {step})")
        if rec.get("text_sha256") != result["text_sha256"]:
            problems.append(f"{name} kaydı bu metne ait değil (metin değişti; kontrolü yeni ajanla yenile)")
        if name == "okuma" and rec.get("ayni_haber") is not True:
            problems.append("okuma kontrolü: okuyucunun anladığı haber, haber cümlesi değil (adım 7)")
    out = {"project": project, "passed": not problems, "text_sha256": result["text_sha256"],
           "problems": problems, "mechanical": result}
    # Bind the actual sources, not a model assertion or a list of filenames.
    out["input_sha256"] = {}
    for rel in ("script/material.md", "claims.json"):
        try:
            with open(os.path.join(project, rel), "rb") as source:
                out["input_sha256"][rel] = hashlib.sha256(source.read()).hexdigest()
        except OSError:
            pass
    return out


def record_result(project: str, out: dict) -> None:
    problems = out["problems"]
    write_json(os.path.join(project, "critic", "script_pass.json" if not problems else "script_fail.json"), out)
    if not problems:
        stale = os.path.join(project, "critic", "script_fail.json")
        if os.path.isfile(stale):
            os.remove(stale)
    else:
        stale = os.path.join(project, "critic", "script_pass.json")
        if os.path.isfile(stale):
            os.remove(stale)
def final(project: str) -> int:
    try:
        job = json.loads(raw_read(os.path.join(project, "job.json")))
    except (OSError, ValueError):
        job = {}
    try:
        story = json.loads(raw_read(os.path.join(project, "01_story_radio.json")))
        text = story.get("radio_cut_text") or ""
    except Exception as e:
        print(json.dumps({"passed": False, "problems": [f"01_story_radio.json okunamadı: {e}"]}, ensure_ascii=False))
        return 1
    out = evaluate_story(project, text, job)
    record_result(project, out)
    print(json.dumps(out, indent=2, ensure_ascii=False))
    return 0 if out["passed"] else 1


def main() -> int:
    sys.stdout.reconfigure(encoding="utf-8")
    p = argparse.ArgumentParser(description="GenStudio seslendirme metni kontrolü")
    p.add_argument("target", help="metin dosyası veya --final ile proje klasörü")
    p.add_argument("--material", help="script/material.md (kaynakta olmayan sayı kontrolü için)")
    p.add_argument("--sha", action="store_true", help="yalnız metnin sha256 değerini yaz")
    p.add_argument("--final", action="store_true", help="proje klasöründe son metni, kaynak kayıtlarını ve doğruluk kaydını doğrula")
    p.add_argument("--brand", help="marka adı (kayıt için)")
    a = p.parse_args()
    if a.final:
        if not os.path.isdir(a.target):
            print("--final için proje klasörü verin", file=sys.stderr)
            return 2
        return final(os.path.abspath(a.target))
    if not os.path.isfile(a.target):
        print(f"dosya yok: {a.target}", file=sys.stderr)
        return 2
    text = read(a.target)
    if a.sha:
        print(text_sha(text))
        return 0
    material = read(a.material) if a.material and os.path.isfile(a.material) else None
    result = check_text(text, material)
    result["file"] = os.path.abspath(a.target)
    if a.brand:
        result["brand"] = a.brand
    proj = find_project(a.target)
    if proj:
        name = os.path.splitext(os.path.basename(a.target))[0]
        write_json(os.path.join(proj, "critic", f"script_check-{name}.json"), result)
    print(json.dumps(result, indent=2, ensure_ascii=False))
    return 0 if result["passed"] else 1


if __name__ == "__main__":
    sys.exit(main())
