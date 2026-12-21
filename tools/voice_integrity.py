"""Word-aligned speech preservation. No provider calls or internal silence cuts."""
import re
import subprocess
import unicodedata
from difflib import SequenceMatcher
from math import isfinite

import numpy as np


def _normalize_token(raw: str) -> str:
    t = raw.lower().replace('ı', 'i')
    t = ''.join(c for c in unicodedata.normalize('NFKD', t) if not unicodedata.combining(c))
    return t


def _phonetic_key(token: str) -> str:
    """Light Turkish/foreign phonetic fold for proper-noun ASR variants (e.g. Dune/Dun, Chani/Sani)."""
    t = _normalize_token(token)
    t = t.replace('ph', 'f').replace('sh', 's').replace('ch', 'c').replace('ck', 'k')
    t = t.replace('qu', 'k').replace('w', 'v').replace('x', 'ks').replace('y', 'i')
    # Collapse doubled letters and minor vowel shifts common when Turkish ASR transcribes English/French names
    t = re.sub(r'(.)\1+', r'\1', t)
    t = t.replace('ee', 'i').replace('oo', 'u').replace('ou', 'u').replace('ea', 'i')
    return t


_ONES = ['sıfır', 'bir', 'iki', 'üç', 'dört', 'beş', 'altı', 'yedi', 'sekiz', 'dokuz']
_TENS = ['', 'on', 'yirmi', 'otuz', 'kırk', 'elli', 'altmış', 'yetmiş', 'seksen', 'doksan']
_SCALES = [(10 ** 9, 'milyar'), (10 ** 6, 'milyon'), (1000, 'bin')]


def number_words(n: int) -> list[str]:
    """Turkish spoken form of a non-negative integer, so '15000' and '15 bin' compare equal."""
    if n == 0:
        return [_ONES[0]]
    out: list[str] = []
    for size, name in _SCALES:
        if n >= size:
            q, n = divmod(n, size)
            if not (size == 1000 and q == 1):
                out += number_words(q)
            out.append(name)
    if n >= 100:
        q, n = divmod(n, 100)
        if q > 1:
            out.append(_ONES[q])
        out.append('yüz')
    if n >= 10:
        out.append(_TENS[n // 10])
        n %= 10
    if n:
        out.append(_ONES[n])
    return out


def _extract_raw_words(text: str) -> list[str]:
    text = re.sub(r'<[^>]+>', ' ', text)
    text = re.sub(r"['’]", '', text)
    text = re.sub(r'(?<=\d)\.(?=\d{3}(?!\d))', '', text)          # 15.000 -> 15000
    text = re.sub(r'(\d+),(\d+)', r'\1 virgül \2', text)
    text = re.sub(r'%\s*(\d+)', r'yüzde \1', text)
    text = re.sub(r'(\d+)\s*%', r'yüzde \1', text)
    text = text.replace('%', ' yüzde ')
    out: list[str] = []
    for w in re.findall(r'[^\W_]+', text, flags=re.UNICODE):
        if w.isdigit() and len(w) <= 12:
            out += number_words(int(w))
        else:
            out.append(w)
    return out


def tokens(text):
    words = _extract_raw_words(text)
    # Common spoken/standard Turkish pairs; no arbitrary fuzzy matching.
    replacements = {'bi': 'bir', 'burda': 'burada', 'orda': 'orada', 'surda': 'surada', 'napicaz': 'neyapacagiz'}
    out = []
    for raw in words:
        w = _normalize_token(raw)
        w = replacements.get(w, w)
        w = re.sub(r'([iu])yom$', r'\1yorum', w)
        w = re.sub(r'([iu])yoz$', r'\1yoruz', w)
        w = re.sub(r'([iu])yo(?=(?:sun|sunuz|lar)?$)', r'\1yor', w)
        w = re.sub(r'(?:acagiz|ecegiz|[iu]caz|[iu]cez)$', 'FUTPL', w)
        w = re.sub(r'(?:acagim|ecegim|[iu]cam|[iu]cem)$', 'FUTSG', w)
        out.append(w)
    return out


def _is_proper_noun_variant(exp_raw: str, exp_tok: str, obs_tok: str) -> bool:
    """Allow close ASR spelling variants ONLY for capitalized/foreign proper nouns or digits.

    Prevents infinite retry loops on names like Dune/Dün, Villeneuve/Vilnöv, Chani/Şani,
    Rotten/Rotın without weakening detection of missing or swapped Turkish words.
    """
    if exp_tok == obs_tok:
        return True
    # Only relax 1-to-1 substitutions for capitalized proper nouns or tokens containing foreign letters/digits
    is_proper = bool(exp_raw) and (exp_raw[0].isupper() or any(ch in exp_raw.lower() for ch in 'qwx'))
    is_digit = any(ch.isdigit() for ch in exp_tok) or any(ch.isdigit() for ch in obs_tok)
    if not (is_proper or is_digit):
        return False
    if is_digit and SequenceMatcher(None, exp_tok, obs_tok).ratio() >= 0.5:
        return True
    pk_e, pk_o = _phonetic_key(exp_tok), _phonetic_key(obs_tok)
    if pk_e == pk_o:
        return True
    if SequenceMatcher(None, pk_e, pk_o).ratio() >= 0.62:
        return True
    # Handle short 3-4 letter foreign names with 1-char ASR vowel drift (e.g. "dune" -> "dun"/"dön")
    if len(exp_tok) >= 3 and len(obs_tok) >= 3 and exp_tok[0] == obs_tok[0]:
        if SequenceMatcher(None, exp_tok, obs_tok).ratio() >= 0.50:
            return True
    return False


def _decode_16k_mono(file) -> np.ndarray:
    """Decode audio via FFmpeg to 16 kHz mono float32 numpy array (immune to PyAV/av 19.x bugs)."""
    proc = subprocess.run(
        ['ffmpeg', '-hide_banner', '-loglevel', 'error', '-i', str(file),
         '-ar', '16000', '-ac', '1', '-f', 'f32le', '-'],
        stdout=subprocess.PIPE, stderr=subprocess.PIPE, check=True,
    )
    return np.frombuffer(proc.stdout, dtype=np.float32)


def transcribe(model, file, language='tr'):
    audio = _decode_16k_mono(file)
    segs, _ = model.transcribe(audio, language=language, vad_filter=False, word_timestamps=True,
                               condition_on_previous_text=False, beam_size=5)
    return [{'word': w.word.strip(), 'start': float(w.start), 'end': float(w.end), 'prob': float(w.probability)}
            for seg in segs for w in seg.words or [] if w.word.strip()]


def align(expected, observed):
    raw_wanted = _extract_raw_words(expected)
    wanted = tokens(expected)
    actual, locations = [], []
    for i, word in enumerate(observed):
        for t in tokens(word['word']):
            actual.append(t)
            locations.append(i)
    matcher = SequenceMatcher(None, wanted, actual, autojunk=False)
    errors = []
    tolerated = []
    matches = {}
    for tag, a, b, c, d in matcher.get_opcodes():
        if tag == 'equal':
            matches.update((a + j, locations[c + j]) for j in range(b - a))
            continue
        # Same speech, different spelling: 'OpenAI' vs 'Open AI', 'GPT 5' vs 'GPT5', split/merged words.
        # Compare the joined letters of both sides; a dropped or swapped word still fails.
        if a < b and c < d:
            je, jo = ''.join(wanted[a:b]), ''.join(actual[c:d])
            if len(je) <= 24 and not _flips_negation(je, jo) and SequenceMatcher(None, je, jo, autojunk=False).ratio() >= 0.85:
                for j in range(b - a):
                    matches[a + j] = locations[c + min(j, d - c - 1)]
                matches[b - 1] = locations[d - 1]
                tolerated.append({'expected': wanted[a:b], 'observed': actual[c:d]})
                continue
        # Check strict 1-to-1 (or equal-length) proper-noun/foreign-name ASR variants
        if tag == 'replace' and (b - a) == (d - c):
            unresolved = []
            for j in range(b - a):
                exp_raw = raw_wanted[a + j] if (a + j) < len(raw_wanted) else ''
                if _is_proper_noun_variant(exp_raw, wanted[a + j], actual[c + j]):
                    matches[a + j] = locations[c + j]
                    tolerated.append({'expected': wanted[a + j], 'observed': actual[c + j]})
                else:
                    unresolved.append((wanted[a + j], actual[c + j]))
            if unresolved:
                errors.append({
                    'kind': tag,
                    'expected': [u[0] for u in unresolved],
                    'observed': [u[1] for u in unresolved],
                })
        else:
            errors.append({'kind': tag, 'expected': wanted[a:b], 'observed': actual[c:d]})
    return {'complete': bool(wanted) and not errors, 'errors': errors, 'tolerated_proper_nouns': tolerated,
            'matches': matches, 'expected_words': len(wanted), 'observed_words': len(actual)}


_NEGATION = ('me', 'ma', 'mi', 'mu', 'm')


def _flips_negation(a, b):
    short, long = sorted((a, b), key=len)
    return any(long[:i] + long[i + len(n):] == short for n in _NEGATION
               for i in range(len(long) - len(n) + 1) if long[i:i + len(n)] == n)


def verdict(result):
    """Heavy damage (missing/added words, many or unlike words, a flipped
    negation) still fails. A few near-miss spellings are reported as suspects
    for the listener instead of blocking the job.
    """
    suspects = []
    for e in result['errors']:
        if e['kind'] != 'replace' or len(e['expected']) != len(e['observed']):
            return False, []
        for want, got in zip(e['expected'], e['observed']):
            if SequenceMatcher(None, want, got, autojunk=False).ratio() < 0.6 or _flips_negation(want, got):
                return False, []
            suspects.append({'expected': want, 'heard': got})
    if len(suspects) > max(2, result['expected_words'] // 50):
        return False, []
    return True, suspects


def describe(result, words=()):
    out = []
    for e in result['errors'][:8]:
        out.append(f"beklenen '{' '.join(e['expected'])}' / duyulan '{' '.join(e['observed'])}'")
    return '; '.join(out)


def crop_bounds(text, words, total, wrapped):
    expected = ('Hazırız. ' + text + ' Bitti.') if wrapped else text
    result = align(expected, words)
    if not result['complete'] and not verdict(result)[0]:
        raise ValueError('ASR did not confirm the complete utterance; raw speech retained. ' + describe(result))
    if not wrapped:
        return (0.0, float(total)), result
    n = len(tokens(text))
    mapping = result['matches']
    if any(i not in mapping for i in (0, 1, n, n + 1)):
        raise ValueError('Helper-word boundaries not recognised; raw speech retained. ' + describe(result))
    before, first, last, after = [words[mapping[i]] for i in (0, 1, n, n + 1)]
    boundaries = [float(before['end']), float(first['start']), float(last['end']), float(after['start'])]
    if any(not isfinite(x) for x in boundaries) or not 0 <= boundaries[0] < boundaries[1] <= boundaries[2] < boundaries[3] <= total:
        raise ValueError('Helper-word boundaries overlap; raw speech retained.')
    if min(boundaries[1] - boundaries[0], boundaries[3] - boundaries[2]) < 0.10:
        raise ValueError('Insufficient separation for a safe crop; raw speech retained.')
    if min(float(w.get('prob', 0)) for w in (before, first, last, after)) < 0.55:
        raise ValueError('Uncertain helper-word boundaries; raw speech retained.')
    return ((boundaries[0] + boundaries[1]) / 2, (boundaries[2] + boundaries[3]) / 2), result
