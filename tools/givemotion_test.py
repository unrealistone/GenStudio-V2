"""Offline GiveMotion -> GenStudio integration. Run npm run test:givemotion."""
import argparse
import math
import os
from pathlib import Path
import shutil
import struct
import tempfile
from unittest.mock import patch
import uuid
import wave

import production_run as pr
import work_units as wu


def sound(path):
    # Synthesized ticks follow the 30 dial markers. No TTS or paid services.
    rate = 48000
    samples = [0.] * (6 * rate)
    for i in range(1, 31):
        start = round((1 + i * .12) * rate)
        for n in range(rate):
            t = n / rate
            freq = 440 * 2 ** ((i//6) / 12)
            tone = math.sin(math.tau * freq * t) + .45 * math.sin(math.tau * 2 * freq * t)
            samples[start+n] += tone * min(1, t * 400) * math.exp(-t * (5 if i == 30 else 23))
    with wave.open(str(path), 'wb') as f:
        f.setparams((1, 2, rate, 0, 'NONE', 'NONE'))
        f.writeframes(b''.join(struct.pack('<h', round(s * 20500)) for s in samples))


def trial(sample):
    p = Path(pr.prepare(dict(kind="video", id=str(uuid.uuid4()), brief="Kare hızı animasyon testi",
                             genre="motion-showreel", aspect="9:16", durationSeconds=6,
                             creative_protocol=True, managed_host=True, voice=False))["workspace"])
    html = (pr.ROOT/"engine/givemotion/demo.html").read_text(encoding="utf8")
    q = dict(id="gm-render", operation="render", feature="givemotion", source="scenes/gm/demo.html",
             output="scenes/gm.mp4", duration=6, fps=30)
    assert wu.select(q)[0]["id"] == "givemotion"
    try:
        wu.execute(p, q)
    except pr.JobError:
        pass
    else:
        raise AssertionError("Direct render bypassed creative protocol")
    quotes = ["GenStudio'da tek bir stil veya tek bir motor dayatılmaz",
              "Profesyonel bir videoyu amatör", "one hero per moment",
              "Ajan kafasından hex renk uydurmaz", "Kinetik okuma kuralı (Hold Time)",
              "Görsel ve müzikal kararları ortak, mutlak zaman ekseni üzerinden kur"]
    basis = [dict(source="script/visual_context.md", quote=x, value=html) for x in quotes]
    option = dict(id="dial", direction="Sayaçla eşleşen otuz çizgi", basis=basis, operator=q,
                  artifact=dict(format="text", path=q["source"], segments=[dict(id="scene", from_basis=list(range(len(quotes))))]))
    wu.prepare(p, dict(id="scene", operation="creative", phase="visual", goal="Kare hızını göster",
                       candidates=[option], selected="dial"))
    wu.execute(p, dict(id="scene", operation="creative", fills={}))
    assert [s['codec_type'] for s in pr.probe(p/q['output'])['streams']] == ['video']
    pr.write_json(p/'scenes/manifest.json', [dict(file=q['output'])])
    sound(p/'audio/ticks.wav')
    assert pr.assemble(p, 'scenes/manifest.json', 'audio/ticks.wav')['ok']
    assert pr.finish(p, 'exports/final.mp4')['passed']
    out = p/'exports/final.mp4'
    assert sorted(s['codec_type'] for s in pr.probe(out)['streams']) == ['audio','video']
    if sample:
        shutil.copyfile(out, sample)
    print("GiveMotion + GenStudio OK")


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('--sample')
    with tempfile.TemporaryDirectory() as tmp, patch.dict(os.environ, dict(
            GENSTUDIO_JOB_HOME=tmp, GENSTUDIO_PROJECTS_DIR='', GENSTUDIO_PROJECTS_REMOTE='', GENSTUDIO_ENV_REMOTE='')):
        trial(parser.parse_args().sample)
