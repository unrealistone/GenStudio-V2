"""Word-aligned speech preservation. No provider calls or internal silence cuts."""
import re
import unicodedata
from difflib import SequenceMatcher
from math import isfinite


def tokens(text):
    text = re.sub(r'<[^>]+>', ' ', text).lower().replace('ı', 'i')
    text = ''.join(c for c in unicodedata.normalize('NFKD', text) if not unicodedata.combining(c))
    text = re.sub(r"['’]", '', text)
    words = re.findall(r'[^\W_]+', text, flags=re.UNICODE)
    # Common spoken/standard Turkish pairs; no arbitrary fuzzy matching.
    replacements = {'bi':'bir', 'burda':'burada', 'orda':'orada', 'surda':'surada', 'napicaz':'neyapacagiz'}
    out = []
    for w in words:
        w = replacements.get(w,w)
        w = re.sub(r'([iu])yom$', r'\1yorum', w)
        w = re.sub(r'([iu])yoz$', r'\1yoruz', w)
        w = re.sub(r'([iu])yo(?=(?:sun|sunuz|lar)?$)', r'\1yor', w)
        w = re.sub(r'(?:acagiz|ecegiz|[iu]caz|[iu]cez)$', 'FUTPL', w)
        w = re.sub(r'(?:acagim|ecegim|[iu]cam|[iu]cem)$', 'FUTSG', w)
        out.append(w)
    return out


def transcribe(model, file, language='tr'):
    segs, _ = model.transcribe(str(file), language=language, vad_filter=False, word_timestamps=True,
                               condition_on_previous_text=False, beam_size=5)
    return [{'word':w.word.strip(), 'start':float(w.start), 'end':float(w.end), 'prob':float(w.probability)}
            for seg in segs for w in seg.words or [] if w.word.strip()]


def align(expected, observed):
    wanted = tokens(expected)
    actual, locations = [], []
    for i, word in enumerate(observed):
        for t in tokens(word['word']):
            actual.append(t)
            locations.append(i)
    matcher = SequenceMatcher(None, wanted, actual, autojunk=False)
    errors = []
    matches = {}
    for tag, a, b, c, d in matcher.get_opcodes():
        if tag != 'equal':
            errors.append({'kind':tag, 'expected':wanted[a:b], 'observed':actual[c:d]})
        else:
            matches.update((a+j, locations[c+j]) for j in range(b-a))
    return {'complete':bool(wanted) and not errors, 'errors':errors, 'matches':matches,
            'expected_words':len(wanted), 'observed_words':len(actual)}


def crop_bounds(text, words, total, wrapped):
    expected = ('Hazırız. ' + text + ' Bitti.') if wrapped else text
    result = align(expected, words)
    if not result['complete']:
        raise ValueError('ASR did not confirm the complete utterance; raw speech retained.')
    if not wrapped:
        return (0.0, float(total)), result
    n = len(tokens(text))
    mapping = result['matches']
    before, first, last, after = [words[mapping[i]] for i in (0,1,n,n+1)]
    boundaries = [float(before['end']),float(first['start']),float(last['end']),float(after['start'])]
    if any(not isfinite(x) for x in boundaries) or not 0 <= boundaries[0] < boundaries[1] <= boundaries[2] < boundaries[3] <= total:
        raise ValueError('Helper-word boundaries overlap; raw speech retained.')
    if min(boundaries[1]-boundaries[0],boundaries[3]-boundaries[2])<0.10:
        raise ValueError('Insufficient separation for a safe crop; raw speech retained.')
    if min(float(w.get('prob',0)) for w in (before,first,last,after))<0.55:
        raise ValueError('Uncertain helper-word boundaries; raw speech retained.')
    return ((boundaries[0]+boundaries[1])/2,(boundaries[2]+boundaries[3])/2),result
