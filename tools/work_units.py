"""System-owned, typed production operations. Creative goals enter as data;
existing specialist tools are resolved and executed here, not as a shell string.
No new provider, model call, package installation or approval is performed.
"""
from __future__ import annotations
import hashlib
import json
import os
from pathlib import Path
import re
import shutil
import subprocess
import sys

ROOT = Path(__file__).resolve().parents[1]
# The same registry supplies discovery, context and execution. Source format
# determines compatibility; the video genre never fixes a universal engine.
OPERATORS = (
    ('sahi-color', 'palette', 'color_palette.py', 'color', 'none', '.json', ()),
    ('sahi-type', 'typography', 'type_system.py', 'typography', 'none', '.json', ()),
    ('image-source', 'media', 'media_fetch.py', 'footage', 'image', 'directory', ('image',)),
    ('video-source', 'media', 'footage_fetch.py', 'footage', 'video', 'directory', ('video',)),
    ('givemotion', 'render', 'givemotion_render.py', 'motion-craft', '.html', '.mp4', ('givemotion',)),
    ('ft-motion', 'render', 'motion_engines.py', 'motion-craft', '.json', '.mp4', ('ft-motion',)),
    ('reelforge-gpu', 'render', 'motion_engines.py', 'motion-craft', '.json', '.mp4', ('reelforge-gpu',)),
    ('hyperframes', 'render', 'motion_engines.py', 'motion-craft', '.html', '.mp4', ('hyperframes',)),
    ('web-canvas', 'render', 'render_webcodecs.mjs', 'motion-craft', '.html', '.mp4', ('canvas',)),
    ('web-page', 'render', 'render_webgl.mjs', 'motion-craft', '.html', '.mp4', ('page', 'canvas')),
    ('clip', 'render', 'ffmpeg', 'footage', '.mp4,.mov,.mkv,.webm', '.mp4', ('clip',)),
    ('captions', 'subtitles', 'engine/subtitle-kit/make_ass.py', 'subtitles', '.json', '.ass', ()),
    ('transcription', 'transcribe', 'footage_sync.py', 'footage', '.wav,.mp3,.m4a,.mp4', 'directory', ()),
    ('matte', 'cutout', 'chroma_key.py', 'visuals', '.png,.jpg,.jpeg,.webp', '.png', ()),
    ('depth-map', 'depth', 'depth_map.py', 'visuals', '.png,.jpg,.jpeg,.webp', '.png', ()),
    ('mix', 'audio', 'audio_master.py', 'audio-edit', '.wav,.mp3,.m4a', '.wav', ()),
    ('ft-score', 'score', 'motion_engines.py', 'audio-edit', '.json', '.wav', ('ft-score',)),
    ('motion-analysis', 'review', 'motion_review.py', 'critic', '.mp4,.mov,.mkv,.webm', 'directory', ('motion-analysis','loop-analysis')),
    ('gemini-voice', 'voice', 'production_run.py', 'audio-edit', 'story', '.wav', ()),
    ('assembly', 'assemble', 'production_run.py', 'director', '.json', '.mp4', ()),
    ('delivery', 'finish', 'production_run.py', 'critic', '.mp4', 'delivery', ()),
    ('timeline', 'timeline', 'export_timeline.py', 'footage', '.json', 'prefix', ()),
)


def tool_path(tool):
    return ROOT / (tool if '/' in tool else 'tools/' + tool)


def available(tool, operator=None):
    if tool == 'type_system.py':
        from studio_brand_assets import locate
        return locate('fonts') is not None
    if tool == 'motion_engines.py':
        from motion_engines import ready
        return ready(operator)
    if tool == 'motion_review.py':
        import importlib.util
        return all(shutil.which(x) for x in ('node','ffmpeg','ffprobe')) and all(importlib.util.find_spec(x) for x in ('numpy','PIL'))
    if tool == 'givemotion_render.py':
        from givemotion_render import ready
        return ready()
    if tool == 'ffmpeg':
        return bool(shutil.which('ffmpeg') and shutil.which('ffprobe'))
    if not tool_path(tool).is_file():
        return False
    if tool.endswith('.mjs'):
        if not shutil.which('node') or not shutil.which('ffmpeg'):
            return False
        # Resolve Playwright at its actual installation, not merely its name
        # in the inventory. The renderer itself validates browser/scene access.
        try:
            return subprocess.run(['node', '-e', "require.resolve('playwright')"], cwd=ROOT, capture_output=True, timeout=3).returncode == 0
        except (OSError, subprocess.TimeoutExpired):
            return False
    return True


def catalog():
    return [dict(id=i, operation=k, tool=t, skill=s, input=src, output=dst,
                 features=list(f), available=available(t,i)) for i,k,t,s,src,dst,f in OPERATORS]


def error(msg):
    from production_run import JobError
    raise JobError(msg)


def select(request, *, candidates=None):
    """Resolve each part independently. No model-authored 'why' or PASS field.
    Canvas fast encoding is selected only when the caller's source contract
    explicitly requires it and the encoder has passed a real capability probe.
    Otherwise the ordinary page renderer is the compatible browser path.
    """
    kind = request.get('operation')
    feature = request.get('feature')
    src = request.get('source', '')
    fmt = Path(src).suffix.lower() if isinstance(src, str) else ''
    out = request.get('output', 'audio/master.wav' if kind=='voice' else '')
    ofmt = Path(out).suffix.lower() if isinstance(out, str) else ''
    found = []
    for c in candidates if candidates is not None else catalog():
        if c['operation'] != kind or not c['available']:
            continue
        if kind == 'media' and feature not in ('image','video'):
            continue
        if c['id'] in ('givemotion', 'ft-motion', 'reelforge-gpu', 'ft-score', 'hyperframes') and feature != c['id']:
            continue
        if feature and feature not in c['features']:
            continue
        if c['input'].startswith('.') and fmt not in c['input'].split(','):
            continue
        if c['output'].startswith('.') and ofmt != c['output']:
            continue
        # Do not assume a GPU encoder works from an installed browser alone.
        if c['id'] == 'web-canvas' and (os.environ.get('GENSTUDIO_MANAGED_WORKSPACE') or not c.get('encoder_verified')):
            continue
        found.append(c)
    if not found:
        error('Bu iş parçasının girdi/çıktı biçimine uygun çalışır kayıtlı araç yok: ' + str(kind))
    return found[0], found


KIT_MARK = '/*@sahi-reel-kit*/'


def inline_kit(source):
    """Renderers load no local scripts, so the shared motion parts are written
    into a built copy of the scene. The authored file stays as it was.
    """
    source = Path(source)
    if source.suffix.lower() not in ('.html', '.htm'):
        return source
    text = source.read_text(encoding='utf-8')
    kits = {
        KIT_MARK: ROOT / 'brands' / 'sahi' / 'motion-kit' / 'sahi-reel-kit.js',
        '/*@sahi-canvas-kit*/': ROOT / 'brands' / 'sahi' / 'canvas-kit' / 'sahi-canvas-kit.js',
    }
    if not any(mark in text for mark in kits):
        return source
    for mark, kit in kits.items():
        if mark in text:
            text = text.replace(mark, kit.read_text(encoding='utf-8'))
    built = source.with_name(source.stem + '.built' + source.suffix)
    built.write_text(text, encoding='utf-8')
    return built


def scene_gate(project, job, source):
    """The scene skills' measurable rules, run on the file that is about to be
    rendered. It does not matter which tool or path wrote that file.
    """
    if job.get('kind') != 'video' or Path(source).suffix.lower() not in ('.html', '.htm'):
        return
    sahi = job.get('brand') == 'sahi'
    checks = [('motion_check.py', [])]
    if sahi or (project / 'color_script.json').is_file():
        checks.append(('color_check.py', []))
    if sahi or (project / 'type_script.json').is_file():
        checks.append(('type_check.py', []))
    if sahi:
        checks.append(('sahi_scene_check.py', ['--force']))
    problems = []
    if sahi:
        problems += [name + ' yok (' + tool + ' çalıştır)' for name, tool in
                     (('color_script.json', 'color_palette.py'), ('type_script.json', 'type_system.py'))
                     if not (project / name).is_file()]
    for name, extra in checks:
        r = subprocess.run([sys.executable, ROOT / 'tools' / name, source, *extra], cwd=ROOT,
                           capture_output=True, text=True, encoding='utf-8', errors='replace', timeout=120,
                           env={**os.environ, 'PYTHONIOENCODING': 'utf-8'})
        if r.returncode:
            lines = [x.strip() for x in (r.stderr + r.stdout).splitlines() if x.strip()]
            problems.append(name + ': ' + ' | '.join(lines[-5:])[:600])
    if problems:
        error('Sahne kontrolü geçmedi; render başlatılmadı. ' + ' || '.join(problems))


def read_part(project, request):
    from production_run import inside, read_json
    if not isinstance(request, dict):
        request = read_json(inside(project, request))
    allowed = {'mood','theme','harmony','subject_hex','extract_from','avoid_pair','guest','aesthetic','id','operation','feature','source','output','query','duration','fps','retake','music','audio','captions','sfx_plan','style','language','sources','limit','font','primary_hex','highlight_hex','outline_hex','max_words','mode','html','genre','technique','domain','inputs','bpm','first','event_times'}
    if not isinstance(request, dict) or set(request) - allowed:
        unknown = sorted(set(request) - allowed) if isinstance(request, dict) else []
        error('İş parçası alanları geçersiz.' + (' Tanınmayan alan: ' + ', '.join(unknown) if unknown else ''))
    if not re.fullmatch(r'[a-zA-Z0-9_-]{1,80}', str(request.get('id',''))):
        error('İş parçası kimliği gerekli.')
    return request


def context(project, job, request, chosen):
    """Load exact specialist content, brand and approved learning for THIS part.
    AI Brain is read-only data. It is never a source of executable commands.
    """
    from production_run import sha
    skill = chosen['skill']
    phase = {'audio-edit':'audio','footage':'visual','motion-craft':'visual','visuals':'visual','color':'visual','typography':'visual','subtitles':'subtitles','director':'director','critic':'quality'}.get(skill,'director')
    texts, files, warnings = [], [], []
    seen = set()
    def add(file, label, expected=None):
        file = Path(file)
        try:
            p = file.resolve(strict=True)
            if p in seen: return
            if not p.is_file() or p.stat().st_size > 1024*1024: raise ValueError()
            digest = sha(p)
            if expected and digest != expected: error('Onaylı bağlam değişti: ' + label)
            texts.append('# ' + label + '\n' + p.read_text(encoding='utf-8'))
            files.append({'source':label,'sha256':digest})
            seen.add(p)
        except (OSError, ValueError, UnicodeError):
            if expected or label.startswith(('Skill:', 'Marka:')):
                error('Zorunlu kaynak bulunamadı: ' + label)
            warnings.append(label + ': erişilemedi')
    add(ROOT/'.agents'/'skills'/('genstudio-'+skill)/'SKILL.md', 'Skill: '+skill)
    from roadmap_guard import load_plan
    if not job.get('native_workshop') and job.get('projectForm') and (project / 'roadmap.lock.json').is_file():
        locked = load_plan(project, job)
        for step in locked['steps']:
            if any(op.endswith('@' + chosen['id']) for op in step['operations'] + [f['operation'] for f in step.get('fallbacks', [])]):
                add(project/'parts'/'.receipts'/('specialist-'+step['role']+'.json'), 'Onaylı uzman kararı: '+step['role'])
    if chosen['id'] in ('ft-motion', 'reelforge-gpu', 'ft-score', 'hyperframes'):
        engine = 'ft-motion' if chosen['id'] == 'ft-score' else chosen['id']
        add(ROOT/'engine'/engine/'README.md', 'Motor: '+engine)
        if job.get('genre') == 'motion-showreel':
            add(ROOT/'.agents/skills/genstudio-motion-reel/SKILL.md', 'Skill: motion-reel')
    if chosen['id'] == 'motion-analysis':
        add(ROOT/'engine/motion-review/README.md', 'Motor: motion-review')
    brand = job.get('brand') or '_template'
    if re.fullmatch(r'[a-z0-9_-]+', brand):
        add(ROOT/'brands'/brand/'BRAND.md', 'Marka: '+brand)
    item = job.get('phase_contexts', {}).get(phase)
    if item:
        # The existing preparation has already selected actual referenced
        # vault notes and brand-specific material. Reuse that context.
        add(project/item['path'], 'Mevcut uzmanlık bağlamı: '+phase, item['sha256'])
    if chosen['operation'] == 'voice':
        item = job.get('phase_contexts', {}).get('script')
        if item: add(project/item['path'], 'Onaylı anlatım', item['sha256'])
    stages = {'palette':'design','typography':'design','media':'visual-research','render':'motion','subtitles':'subtitles','transcribe':'edit','cutout':'design','depth':'3d','audio':'audio','score':'audio','review':'quality','voice':'voice','assemble':'edit','finish':'quality','timeline':'edit'}
    lc = dict(job.get('learning_context') or {})
    lc.update({k:request[k] for k in ('genre','technique','domain') if isinstance(request.get(k),str)})
    lc['tool'] = chosen['tool']
    brain = None
    try:
        from brain_path import resolve
        brain = resolve()
    except (ValueError,OSError): pass
    if shutil.which('node'):
        args=['node',str(ROOT/'tools/learning.cjs'),'resolve','--stage',stages[chosen['operation']],'--context-json',json.dumps(lc,ensure_ascii=False)]
        if brain: args+=['--brain-root',str(brain)]
        try:
            r=subprocess.run(args,capture_output=True,text=True,encoding='utf-8',timeout=5)
            result=json.loads(r.stdout)
            if result.get('conflicts') or result.get('pending'):
                warnings.append('Öğrenme seçimi: '+json.dumps({'conflicts':result.get('conflicts'),'pending':result.get('pending')},ensure_ascii=False))
            for m in result.get('materials',[]):
                if not m.get('available'):
                    warnings.append(m['path']+': erişilemedi'); continue
                base=brain if m['kind']=='knowledge' else ROOT
                if base and m['path'].endswith('.md'):
                    add(base/m['path'],('AI Brain verisi: ' if m['kind']=='knowledge' else 'Onaylı yöntem: ')+m['path'])
        except (OSError,ValueError,subprocess.TimeoutExpired,KeyError): warnings.append('Öğrenme seçimine erişilemedi')
    return {'text':'\n\n'.join(texts),'sources':files,'warnings':warnings}


def select_for_project(project, request):
    from production_run import job_at
    from roadmap_guard import candidates_for
    p, j = job_at(project)
    return select(request, candidates=candidates_for(p, j, request, catalog()))


def prepare(project, request):
    from production_run import job_at, inside, read_json
    p,j = job_at(project)
    if j.get("managed_host"):
        os.environ["GENSTUDIO_MANAGED_WORKSPACE"] = str(p)
    raw = request if isinstance(request, dict) else read_json(inside(p, request))
    if isinstance(raw, dict) and raw.get("operation") == "creative":
        import creative_work
        if j.get("kind") == "script" and raw.get("phase") != "script":
            error("Bu görev yalnız metin üretimidir.")
        return creative_work.context(p, raw) if raw.get("context_only") is True else creative_work.prepare(p, raw)
    if j.get("kind") == "script":
        error("Bu görev yalnız metin üretimidir.")
    q = read_part(p,raw)
    if j.get("kind") == "audio" and q.get("operation") != "voice":
        error("Bu görev yalnız seslendirmedir.")
    chosen, compatible = select_for_project(p, q)
    return {'ok':True,'part':q['id'],'selected':chosen,'compatible':compatible,'context':context(p,j,q,chosen)}


def execute(project, request, *, _compiled=False):
    import production_run as pr
    p,j = pr.job_at(project)
    raw = request if isinstance(request, dict) else pr.read_json(pr.inside(p, request))
    if j.get("managed_host"):
        os.environ["GENSTUDIO_MANAGED_WORKSPACE"] = str(p)
    if isinstance(raw, dict) and raw.get("operation") == "creative":
        import creative_work
        if j.get("kind") == "audio":
            error("Bu görev yalnız mevcut metnin seslendirilmesidir.")
        result = creative_work.execute(p, raw)
        if j.get("workflow") != 2 and j.get("native_host") and j.get("news") and result.get("ok") and result.get("output") == "01_story_radio.json":
            pr.run([sys.executable, ROOT / "tools" / "script_check.py", p, "--final"])
        return result
    if j.get("kind") == "script":
        error("Bu görev yalnız metin üretimidir.")
    q=read_part(p,raw)
    if j.get("kind") == "audio" and q.get("operation") != "voice":
        error("Bu görev yalnız seslendirmedir.")
    # Always resolve the operator and its actual context inside execution.
    prepared = prepare(p, q)
    chosen = prepared["selected"]
    from roadmap_guard import allowed, output_for, record_failure
    planned_output = output_for(q)
    planned = allowed(p, j, q["operation"], chosen["id"], planned_output)
    if planned and q["operation"] == "voice":
        if q.get("retake"):
            error("Aynı ücretli seslendirme için yeni çağrı yol haritasında ayrı yetki gerektirir.")
    if j.get("creative_protocol") and not j.get("native_workshop") and not _compiled and q.get("operation") in ("render", "score") and chosen["id"] in ("web-canvas","web-page","givemotion","ft-motion","reelforge-gpu","ft-score","hyperframes"):
        source = pr.inside(p,q["source"])
        if source.relative_to(p).parts[0] in ("scenes","build","audio"):
            error("Yazılan sahne, seçilen yaratıcı kararın artifact/operator girdisiyle yürütülür.")
    try:
        return _execute_selected(p, j, q, prepared, planned, planned_output)
    except (pr.JobError, OSError, ValueError, subprocess.SubprocessError) as exc:
        record_failure(p, j, planned, q["operation"] + "@" + chosen["id"], q, exc)
        raise


def _execute_selected(p, j, q, prepared, planned, planned_output):
    import production_run as pr
    from roadmap_guard import remember
    chosen = prepared["selected"]
    ctx=prepared["context"]
    op=q['operation']; tool=chosen['tool']
    actual = op + "@" + chosen["id"]
    w,h=pr.ASPECTS[j.get('aspect') or '16:9']
    aspect=j.get('aspect') or '16:9'
    src=lambda key='source': pr.inside(p,q[key])
    def dst(key='output'):
        v=pr.inside(p,q[key],must_exist=False)
        if not v.is_relative_to(p) or '.receipts' in v.relative_to(p).parts or v.relative_to(p).parts[0] not in ('assets','scenes','audio','exports','critic','build','script','parts') or v.name in ('job.json','BRIEF.md','plan.json') or v.name.endswith('_context.md'):
            error('İş parçası çıktı hedefi korunan kayıttır.')
        v.parent.mkdir(parents=True,exist_ok=True)
        return v
    def duration():
        d=float(q['duration'])
        if not 0<d<=14400 or (j.get('durationSeconds') and d>j['durationSeconds']+.02): error('İş parçası süresi görevle uyumsuz.')
        return d
    def fps():
        n=int(q.get('fps',30))
        if not 1<=n<=120: error('Kare hızı geçersiz.')
        return n
    def cmd(*args):
        return [sys.executable,tool_path(tool),*args]
    argv=None; output=None; result=None
    if op in ('palette','typography'):
        from studio_brand_assets import build_brand_output
        output, result = build_brand_output(p, j, q, op)
        remember(p,j,planned,planned_output,result,actual)
        return {**result,'part':q['id'],'operation':op,'selected':chosen['id'],'tool':tool}
    elif op=='voice':
        result=pr.voice(p,q.get('style',''),str(src('music')) if q.get('music') else None,q.get('source'),bool(q.get('retake')))
    elif op=='assemble':
        result=pr.assemble(p,str(src()),str(src('audio')) if q.get('audio') else None,str(dst()),q.get('captions'),fps=fps())
    elif op=='finish':
        result=pr.finish(p,str(src()),str(src('html')) if q.get('html') else None)
    elif op=='media':
        output=dst(); output.mkdir(exist_ok=True)
        query=q.get('query')
        if not isinstance(query,str) or not query.strip(): error('Medya sorgusu gerekli.')
        limit=int(q.get('limit',4 if chosen['id']=='image-source' else 2))
        if not 1<=limit<=30: error('Medya sayısı geçersiz.')
        if chosen['id']=='image-source':
            sources=q.get('sources','wikimedia,nasa,loc' if j.get('genre')=='documentary-history' else 'wikimedia')
            if not set(sources.split(','))<={'cleveland','wikimedia','nasa','loc'}: error('Görsel kaynağı geçersiz.')
            argv=cmd(query,output,'--sources',sources,'--limit',str(limit),'--min-width',str(w),'--min-height',str(h))
        else:
            sources=q.get('sources','pexels,nasa,wikimedia')
            if not set(sources.split(','))<={'pexels','nasa','wikimedia'}: error('Video kaynağı geçersiz.')
            if aspect not in ('9:16','16:9'): error('Mevcut klip aracı bu oranı desteklemiyor.')
            argv=cmd('fetch',query,output,'--sources',sources,'--limit',str(limit),'--aspect',aspect,'--max-dur',str(duration()),'--grade','none')
    elif op=='render':
        output=dst(); d=duration(); fr=fps(); source=src()
        source = inline_kit(source)
        scene_gate(p, j, source)
        if chosen['id']=='clip':
            info=pr.probe(source)
            if not any(v.get('codec_type')=='video' for v in info.get('streams',[])) or float(info['format']['duration'])+.04<d: error('Kaynak klip istenen süreyi karşılamıyor.')
            argv=['ffmpeg','-v','error','-y','-i',source,'-t',str(d),'-vf',f'scale={w}:{h}:force_original_aspect_ratio=decrease,pad={w}:{h}:(ow-iw)/2:(oh-ih)/2,setsar=1,fps={fr}', '-an','-c:v','libx264','-pix_fmt','yuv420p','-crf','18','-threads','2',output]
        elif chosen['id']=='givemotion':
            argv=cmd('--project',p,'--html',source,'--out',output,'--duration',str(d),'--fps',str(fr),'--width',str(w),'--height',str(h))
        elif chosen['id'] in ('ft-motion', 'reelforge-gpu', 'hyperframes'):
            argv=cmd('--engine',chosen['id'],'--project',p,'--source',source,'--out',output,'--duration',str(d),'--fps',str(fr),'--width',str(w),'--height',str(h))
        else:
            argv=['node',tool_path(tool),'--html',source,'--out',output,'--duration',str(d),'--fps',str(fr),'--width',str(w),'--height',str(h)]
            if j.get("managed_host") and chosen["id"] == "web-page":
                argv.extend(["--mount", str(p / "assets")])
    elif op=='subtitles':
        output=dst()
        if aspect not in ('9:16','16:9'): error('Mevcut altyazı aracı bu oranı desteklemiyor.')
        argv=cmd(src(),output,'--aspect',aspect)
        for k in ('font','primary_hex','highlight_hex','outline_hex','max_words'):
            if k in q: argv+=['--'+k.replace('_','-'),str(q[k])]
    elif op=='transcribe':
        output=dst(); output.mkdir(exist_ok=True); argv=cmd('transcribe',src(),output,'--language',q.get('language','tr'))
    elif op=='cutout':
        output=dst(); argv=cmd(src(),output,'--mode',q.get('mode','green'))
    elif op=='depth':
        output=dst(); argv=cmd(src(),output)
    elif op=='review':
        import math
        output=dst()
        argv=cmd(src(),'--out',output)
        if q.get('bpm') is not None:
            bpm=float(q['bpm']); first=float(q.get('first',0))
            if not 40<=bpm<=300 or not 0<=first<=36000: error('Beat analizi zamanları geçersiz.')
            argv+=['--bpm',str(bpm),'--first',str(first)]
        elif q.get('first') is not None:
            error('İlk beat zamanı için BPM gerekli.')
        events=q.get('event_times')
        if events is not None:
            if not isinstance(events,list) or not all(type(x) in (int,float) and math.isfinite(x) and x>=0 for x in events):
                error('Görsel event zamanları geçersiz.')
            if events: argv+=['--events',','.join(map(str,events))]
        if q.get('feature')=='loop-analysis': argv+=['--loop']
    elif op=='score':
        output=dst()
        argv=cmd('--engine','ft-score','--project',p,'--source',src(),'--out',output,'--duration',str(duration()))
    elif op=='audio':
        from production_inputs import audio_settings
        standard=audio_settings(ROOT)
        output=dst(); argv=cmd('--voice',src(),'--out',output,'--target-lufs',standard['lufs'],'--target-tp',standard['peak'])
        if q.get('music'): argv+=['--music',src('music')]
        if q.get('sfx_plan'):
            plan = src('sfx_plan')
            events = pr.read_json(plan)
            if not isinstance(events, list) or not events:
                error('Efekt planı boş veya geçersiz.')
            for event in events:
                if not isinstance(event, dict) or not isinstance(event.get('file'), str):
                    error('Efekt dosyası eksik.')
                pr.inside(p, plan.parent / event['file'])
            argv += ['--sfx-plan', plan]
    elif op=='timeline':
        output=dst(); argv=cmd(src(),output)
    else: error('İşlem tanımsız.')
    if argv is not None:
        # Reuse only inputs with fully known dependency closure. Browser
        # scenes may reference other files; media searches are time-sensitive.
        cacheable=op in ('subtitles',) or (op=='render' and chosen['id']=='clip')
        hashes={}
        if cacheable:
            for k in ('source','music'):
                if q.get(k): hashes[k]=pr.sha(src(k))
        codehash=pr.sha(tool_path(tool)) if tool!='ffmpeg' else pr.run(['ffmpeg','-version'],5).splitlines()[0]
        key_request={k:v for k,v in q.items() if k!='id'}
        key=hashlib.sha256(json.dumps([key_request,hashes,codehash,aspect,ctx['sources']],sort_keys=True,ensure_ascii=False).encode()).hexdigest()
        receipts=p/'parts'/'.receipts'; receipts.mkdir(parents=True,exist_ok=True)
        recfile=receipts/('operation-'+q['id']+'.json')
        cachefile=receipts/('cache-'+key+'.json')
        previous=pr.read_json(cachefile) if cachefile.is_file() else (pr.read_json(recfile) if recfile.is_file() else {})
        if cacheable and output.is_file() and previous.get('key')==key and previous.get('sha256')==pr.sha(output):
            reused={**previous,'part':q['id'],'cached':True}
            pr.write_json(recfile,reused)
            remember(p,j,planned,planned_output,reused,actual)
            return reused
        try:
            pr.run(argv,1800)
        except (pr.JobError, subprocess.TimeoutExpired):
            # Use disjoint, free public collections only for unrestricted
            # image discovery. Never repeat a paid or user-pinned operation.
            if chosen["id"] != "image-source" or "sources" in q:
                raise
            remaining = [s for s in ("wikimedia", "loc", "nasa", "cleveland") if s not in sources.split(",")]
            if not remaining:
                raise
            argv[argv.index("--sources")+1] = ",".join(remaining)
            pr.run(argv,1800)
        if op=='render':
            meta=pr.probe(output); v=next((s for s in meta['streams'] if s.get('codec_type')=='video'),{})
            if (v.get('width'),v.get('height'))!=(w,h) or abs(float(meta['format']['duration'])-duration())>max(.1,2/fps()): error('Üretilen sahne görev parametreleriyle uyumsuz.')
        if op=='score':
            meta=pr.probe(output); a=next((s for s in meta['streams'] if s.get('codec_type')=='audio'),{})
            if (a.get('sample_rate'),a.get('channels'))!=('48000',2) or abs(float(meta['format']['duration'])-duration())>0.001: error('Skor süresi veya ses formatı geçersiz.')
        if op=='timeline' and not any(output.with_suffix(ext).is_file() for ext in ('.otio','.fcpxml','.edl')): error('Zaman çizelgesi çıktısı yok.')
        if output.is_file() and output.stat().st_size==0: error('Boş çıktı.')
        if not output.exists() and op!='timeline': error('Seçilen araç gerçek çıktı oluşturmadı.')
        if output.is_dir() and not any(x.is_file() for x in output.rglob('*')): error('Seçilen araç kullanılabilir dosya üretmedi.')
        result={'ok':True,'output':str(output)}
        if output.is_file(): result['sha256']=pr.sha(output)
        rec={**result,'job':j['id'],'part':q['id'],'operation':op,'selected':chosen['id'],'tool':tool,'key':key,'context_sources':ctx['sources']}
        if op == "audio":
            # A score is music evidence only when the actual current WAV was
            # used as a mix input, just like an explicit music file.
            score_input = False
            for f in receipts.glob("operation-*.json"):
                r = pr.read_json(f)
                if (r.get("job") == j["id"] and r.get("ok") and r.get("selected") == "ft-score"
                        and r.get("output") == str(src()) and r.get("sha256") == pr.sha(src())):
                    score_input = True
                    break
            rec.update(music=bool(q.get("music")) or score_input, sfx=bool(q.get("sfx_plan")))
        pr.write_json(recfile,rec)
        if cacheable: pr.write_json(cachefile,rec)
        remember(p,j,planned,planned_output,rec,actual)
        return rec
    if planned and result.get('noise_gate_passed') is False:
        error('Ses kalite kontrolü geçmedi; ham kayıt korunuyor, yeni ücretli çağrı yapılmadı.')
    remember(p,j,planned,planned_output,result,actual)
    return {**result,'part':q['id'],'operation':op,'selected':chosen['id'],'tool':tool,'context_sources':ctx['sources']}
