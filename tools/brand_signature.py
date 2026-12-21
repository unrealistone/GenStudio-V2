"""System-owned SAHI closing signature, applied in the existing assembly pass."""
from pathlib import Path
import hashlib
import subprocess
from PIL import Image, ImageChops, ImageStat

LOGO = 'brands/sahi/assets/sahi-logo-v2-siyah-1200.png'


def sha(path):
    return hashlib.sha256(Path(path).read_bytes()).hexdigest()


def prepare(root, job, tmp, width, height, duration):
    if job.get('brand') != 'sahi' or job.get('kind') != 'video':
        return None
    logo = Path(root) / LOGO
    with Image.open(logo) as source:
        mark = source.convert('RGBA')
    bbox = mark.getchannel('A').getbbox()
    if not bbox:
        raise ValueError('SAHI logo asset is empty')
    mark = mark.crop(bbox)
    # A short closing signature, not a permanent watermark. Keep the subtitle
    # area clear and the original mark proportions intact.
    margin = max(8, round(width * .045))
    pad = max(6, round(width * .015))
    panel_width = max(32, round(width * .25))
    mark.thumbnail((panel_width - 2 * pad, round(height * .13)), Image.Resampling.LANCZOS)
    panel_width = mark.width + 2 * pad
    panel_height = mark.height + 2 * pad
    # Even positions keep YUV420 chroma alignment deterministic.
    x = (width - margin - panel_width) // 2 * 2
    y = margin // 2 * 2
    panel = Image.new('RGBA', (panel_width, panel_height), '#F2EDE4')
    panel.alpha_composite(mark, (pad, pad))
    image = Path(tmp) / 'sahi-signature.png'
    panel.save(image)
    start = max(0., duration - min(1.2, max(.3, duration * .18)))
    return {'file': str(image), 'logo_sha256': sha(logo), 'x': x, 'y': y,
            'width': panel_width, 'height': panel_height, 'start': start,
            'end': duration}


def filter_for(spec, base, index):
    return (f"[{base}][{index}:v]overlay=x={spec['x']}:y={spec['y']}:"
            f"enable='gte(t,{spec['start']:.6f})':eof_action=repeat[branded]")


def verify(video, spec):
    # Read an actual encoded frame from the signature interval. A JSON claim
    # or a filename in the scene cannot satisfy this check.
    stamp = (spec['start'] + spec['end']) / 2
    frame = Path(spec['file']).with_name('signature-frame.png')
    subprocess.run(['ffmpeg', '-v', 'error', '-y', '-ss', f'{stamp:.6f}', '-i', str(video),
                    '-frames:v', '1', '-threads', '1', str(frame)], check=True, timeout=30,
                   capture_output=True)
    with Image.open(frame) as im, Image.open(spec['file']) as expected:
        actual = im.convert('RGB').crop((spec['x'], spec['y'], spec['x'] + spec['width'], spec['y'] + spec['height']))
        error = sum(ImageStat.Stat(ImageChops.difference(actual, expected.convert('RGB'))).mean) / 3
    if error > 12:
        raise ValueError(f'SAHI logo not visible in encoded closing frame (MAE {error:.2f})')
    return {'logo_sha256': spec['logo_sha256'], 'frame_seconds': stamp,
            'mean_pixel_error': round(error, 3), 'visible': True}
