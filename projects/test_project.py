"""Actual file handover and video render test; no cloud account is contacted."""
import json
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile

SCRIPT = Path(__file__).with_name('project.py')

def run(*args, ok=True):
    result = subprocess.run([sys.executable, str(SCRIPT), *map(str, args)], capture_output=True, text=True)
    assert (result.returncode == 0) == ok, result.stderr
    return result.stdout.strip()

with tempfile.TemporaryDirectory() as temp:
    root = Path(temp)
    a, b, c, d = [root / name for name in 'abcd']
    (a / 'media').mkdir(parents=True)
    source = a / 'media/source.mp4'
    subprocess.run(['ffmpeg', '-v', 'error', '-f', 'lavfi', '-i', 'testsrc2=size=640x360:rate=30:duration=3', '-f', 'lavfi', '-i', 'sine=frequency=440:duration=3', '-c:v', 'libx264', '-c:a', 'aac', '-shortest', str(source)], check=True)
    first = run(a, 'checkpoint', '--parent', 'none', '--type', 'tutorial', '--done', 'Kaynak hazır', '--next', 'Kesim', '--file', 'media/source.mp4')
    shutil.copytree(a, b)
    state = json.loads(run(b, 'resume'))
    assert state['id'] == first and state['next'] == 'Kesim'
    cut = b / 'media/cut-v1.mp4'
    subprocess.run(['ffmpeg', '-v', 'error', '-i', str(b / 'media/source.mp4'), '-ss', '0.5', '-t', '2', '-c:v', 'libx264', '-c:a', 'aac', str(cut)], check=True)
    second = run(b, 'checkpoint', '--parent', first, '--type', 'tutorial', '--done', 'Kesim hazır', '--next', 'Ses düzenleme', '--file', 'media/cut-v1.mp4')
    shutil.copytree(b, c)
    state = json.loads(run(c, 'resume'))
    assert state['id'] == second and state['next'] == 'Ses düzenleme'
    duration = float(subprocess.check_output(['ffprobe', '-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', str(c / 'media/cut-v1.mp4')], text=True))
    assert abs(duration - 2) < 0.05
    run(c, 'checkpoint', '--parent', first, '--type', 'tutorial', '--done', 'Eski', '--next', 'Yok', ok=False)
    shutil.copytree(b, d)
    (d / 'media/cut-v1.mp4').unlink()
    run(d, 'resume', ok=False)
    shutil.copy2(cut, d / 'media/cut-v1.mp4')
    with (d / 'media/cut-v1.mp4').open('ab') as stream:
        stream.write(b'x')
    run(d, 'resume', ok=False)
    branch = run(a, 'checkpoint', '--parent', first, '--type', 'tutorial', '--done', 'Başka iş', '--next', 'Kontrol')
    shutil.copy2(a / 'project-state' / (branch + '.json'), c / 'project-state')
    run(c, 'resume', ok=False)
print('PASS: real render, portable handover, stale save, missing/corrupt asset, divergent history')
