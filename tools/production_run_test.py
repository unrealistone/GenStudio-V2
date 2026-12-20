#!/usr/bin/env python3
"""Actual FFmpeg production regression, with deliberately synthetic media.
No provider request, no publication, no real user project, no claim of editorial quality.
"""
import base64
import contextlib
import io
import json
import os
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch
import uuid
import wave

import production_run as pr
import tts_natural as tts


class ProductionTests(unittest.TestCase):
    def test_full_render(self):
        with tempfile.TemporaryDirectory(prefix='gs-video-test-') as tmp, patch.dict(os.environ, {'GENSTUDIO_JOB_HOME':tmp,'GENSTUDIO_PROJECTS_DIR':'','GENSTUDIO_PROJECTS_REMOTE':'','GENSTUDIO_ENV_REMOTE':''}):
            spec={'kind':'video','id':str(uuid.uuid4()),'brief':'Synthetic video assembly regression; not an editorial product.','genre':'shorts-kinetic','aspect':'9:16','durationSeconds':2,'voice':False}
            job=pr.prepare(spec)
            p=Path(job['workspace'])
            # Generate two distinct actual video streams, not a fabricated MP4 receipt.
            for idx,color in enumerate(('red','blue')):
                pr.run(['ffmpeg','-v','error','-y','-f','lavfi','-i',f'color=c={color}:s=270x480:r=30:d=1','-c:v','libx264','-threads','1','-pix_fmt','yuv420p',p/'scenes'/f'{idx}.mp4'])
            pr.write_json(p/'scenes'/'manifest.json',[{'file':f'scenes/{i}.mp4'} for i in range(2)])
            result=pr.assemble(p,'scenes/manifest.json',None)
            v=Path(result['video'])
            meta=pr.validate_output(p,spec,v)
            self.assertEqual((meta['streams'][0]['width'],meta['streams'][0]['height']),(1080,1920))
            self.assertAlmostEqual(float(meta['format']['duration']),2,places=1)
            self.assertEqual(result['sha256'],pr.sha(v))
            with self.assertRaises(pr.JobError): pr.validate_output(p,{**spec,'durationSeconds':30},v)
            with self.assertRaises(pr.JobError): pr.validate_output(p,{**spec,'voice':True},v)
            with self.assertRaises(pr.JobError): pr.validate_output(p,{**spec,'aspect':'16:9'},v)
            with self.assertRaises(pr.JobError): pr.validate_output(p,{**spec,'realMedia':True},v)
            # Managed delivery measures the actual file, never a fabricated reviewer verdict.
            self.assertFalse((p/'04_independent_critic.json').exists())
            done=pr.finish(p,'exports/final.mp4')
            self.assertTrue(done['passed']);self.assertEqual(done['sha256'],pr.sha(v));self.assertFalse(done['driveVerified'])
            # A local test must not masquerade as successful Drive synchronization.
            pr.write_json(p/'job.json',{**pr.read_json(p/'job.json'),'drive':True,'transport':{'mode':'connector','folder':p.name,'remote':None}})
            done=pr.finish(p,'exports/final.mp4');self.assertFalse(done['driveVerified']);self.assertIn('next',done)
            # A broken file cannot reuse the previous technical receipt.
            v.write_bytes(b'invalid-video')
            with self.assertRaises(pr.JobError): pr.finish(p,'exports/final.mp4')
            self.assertFalse((p/'critic'/'job_delivery.json').exists())

    def test_creative_script_project(self):
        import work_units as wu
        from creative_work import story_current
        with tempfile.TemporaryDirectory() as temp, patch.dict(os.environ, {"GENSTUDIO_JOB_HOME": temp, "GENSTUDIO_PROJECTS_DIR": "", "GENSTUDIO_PROJECTS_REMOTE": ""}):
            job=pr.prepare({"kind":"script","id":str(uuid.uuid4()),"brief":"Sahi Teknoloji için metin yaz.","genre":"shorts-kinetic","aspect":"9:16","brand":"sahi","channel":"teknoloji","news":True,"creative_protocol":True,"managed_host":True,"durationSeconds":30})
            p=Path(job["workspace"])
            self.assertEqual(set(job["phaseContexts"]), {"director","script"})
            self.assertFalse((p/"audio").exists())
            self.assertIn("anlatim-ornekleri.md",(p/"script/style_context.md").read_text(encoding="utf-8"))
            material = "## Olay\nSomut olay: bir uygulamanın erişim koşulları ülkelere göre değişiyor.\n## Ayrıntılar\n" + ("Erişim koşulları ve ilgili açıklama metni. " * 6) + "\n## Kalp\nKullanıcıların gördüğü özellikler aynı değil.\n## Haber\n" + ("Uygulamaya ilişkin açıklamanın koşulları ve kapsamı. " * 6)
            (p/"script/material.md").write_text(material,encoding="utf-8")
            pr.write_json(p/"claims.json",[{"text":"Açılış B. Olayın açıklaması.", "sources":[{"url":"https://example.org/a","quote":"Açılış B. Olayın açıklaması."},{"url":"https://example.com/b","quote":"Olayın açıklaması. Açılış B."}]}])
            context=wu.prepare(p,{"id":"story","operation":"creative","phase":"script","context_only":True})
            header=context["sources"]["script/style_context.md"]["text"].splitlines()[0]
            quote="Her haber kendi akışıyla anlatılır."
            basis=[{"source":"script/material.md","quote":"Somut olay"},{"source":"script/style_context.md","quote":quote}]
            options=[{"id":key,"direction":"Gerçek olaydan nedene geç.","basis":[{**item,"value":hook} for item in basis],"artifact":{"format":"story","path":"01_story_radio.json","segments":[{"id":"opening","from_basis":[0,1]},{"id":"body","direction":"Olayı açıkla."}]}} for key,hook in (("a","Açılış A."),("b","Açılış B."),("c","Açılış C."))]
            import copy
            bad=copy.deepcopy(options)
            bad[1]["basis"][1]["quote"]=header
            with self.assertRaisesRegex(pr.JobError, "uzmanlık metninden"):
                wu.prepare(p,{"id":"story","operation":"creative","phase":"script","goal":"Doğal anlatım","candidates":bad,"selected":"b"})
            detached=copy.deepcopy(options)
            detached[1]["artifact"]["segments"]=[{"id":"opening","literal":"Başka bir olay."},{"id":"body","from_basis":[0,1]}]
            with self.assertRaisesRegex(pr.JobError, "girişinin kendisini"):
                wu.prepare(p,{"id":"story","operation":"creative","phase":"script","goal":"Doğal anlatım","candidates":detached,"selected":"b"})
            decision=wu.prepare(p,{"id":"story","operation":"creative","phase":"script","goal":"Doğal anlatım","candidates":options,"selected":"b"})
            self.assertEqual(decision["producer_input"]["id"],"b")
            with self.assertRaises(pr.JobError):
                wu.execute(p,{"id":"story","operation":"creative","fills":{"body":"Bu videoda dönüm noktası."}})
            self.assertFalse((p/"01_story_radio.json").exists())
            with self.assertRaisesRegex(pr.JobError, "kaynaklı iddialarda"):
                wu.execute(p,{"id":"story","operation":"creative","fills":{"body":"Mars gezegeninde şirket kuruldu."}})
            self.assertFalse((p/"01_story_radio.json").exists())
            result=wu.execute(p,{"id":"story","operation":"creative","fills":{"body":"Olayın açıklaması."}})
            self.assertTrue(pr.read_json(p/"critic/script_pass.json")["passed"])
            self.assertEqual(result["text"],"Açılış B.\n\nOlayın açıklaması.")
            self.assertTrue(story_current(p))
            self.assertTrue(pr.status(p)["storyCurrent"])
            with self.assertRaises(pr.JobError):
                wu.execute(p,{"id":"video","operation":"render","source":"x.html","output":"exports/x.mp4"})

    def test_audio_only_managed_source(self):
        import work_units as wu
        with tempfile.TemporaryDirectory() as temp, patch.dict(os.environ, {"GENSTUDIO_JOB_HOME": temp, "GENSTUDIO_PROJECTS_DIR": "", "GENSTUDIO_PROJECTS_REMOTE": "", "GENSTUDIO_GEMINI_VOICE_ID":"voice_fixture"}):
            job=pr.prepare({"kind":"audio","id":str(uuid.uuid4()),"brief":"Son metni Gemini ile seslendir.","genre":"hybrid","voice":True,"clone":True,"gemini":True})
            p=Path(job["workspace"])
            self.assertEqual(set(job["phaseContexts"]), {"director","audio"})
            self.assertFalse((p/"scenes").exists())
            (p/"script/narration.txt").write_text("Kullanıcının son metni.",encoding="utf-8")
            self.assertFalse(pr.status(p)["audioCurrent"])
            with patch.object(pr,"modal_voice_client",return_value=None), patch.object(pr,"direct_gemini_available",return_value=False), patch.object(pr,"bridge_voice",return_value={"ok":True,"pending":"modal_tts"}) as bridge, patch.object(pr,"run") as run:
                with patch.dict(os.environ,{"GENSTUDIO_MODAL_BRIDGE":"1"}):
                    result=wu.execute(p,{"id":"voice","operation":"voice","source":"script/narration.txt"})
                self.assertEqual(result["pending"],"modal_tts")
                self.assertEqual(bridge.call_args.args[1],"Kullanıcının son metni.")
                run.assert_not_called()
            with self.assertRaises(pr.JobError):
                wu.execute(p,{"id":"video","operation":"render","source":"x.html","output":"exports/x.mp4"})

    def test_managed_parts(self):
        import work_units as wu
        with tempfile.TemporaryDirectory(prefix='gs-part-test-') as tmp, patch.dict(os.environ, {'GENSTUDIO_JOB_HOME':tmp,'GENSTUDIO_PROJECTS_DIR':'','GENSTUDIO_PROJECTS_REMOTE':'','GENSTUDIO_ENV_REMOTE':''}):
            p=Path(pr.prepare({'kind':'video','id':str(uuid.uuid4()),'creative_protocol':True,'brief':'Synthetic part selection regression','genre':'shorts-kinetic','aspect':'9:16','durationSeconds':2,'voice':False})['workspace'])
            pr.run(['ffmpeg','-v','error','-y','-f','lavfi','-i','color=c=red:s=270x480:r=30:d=1','-c:v','libx264','-threads','1','-pix_fmt','yuv420p',p/'scenes'/'source.mp4'])
            q={'id':'visual-a','operation':'render','feature':'clip','source':'scenes/source.mp4','output':'scenes/normalized.mp4','duration':1}
            part=wu.prepare(p,q);self.assertEqual(part['selected']['id'],'clip');self.assertIn('Skill: footage',part['context']['text'])
            rec=wu.execute(p,q);self.assertEqual(rec['sha256'],pr.sha(rec['output']));self.assertTrue(wu.execute(p,q)['cached']);self.assertTrue(wu.execute(p,{**q,'id':'visual-b'})['cached'])
            meta=pr.probe(rec['output']);self.assertEqual((meta['streams'][0]['width'],meta['streams'][0]['height']),(1080,1920))
            pr.write_json(p/'scenes'/'manifest.json',[{'file':'scenes/source.mp4'}])
            with self.assertRaisesRegex(pr.JobError, 'Kurgu girdisi'):
                pr.assemble(p,'scenes/manifest.json',None)
            pr.write_json(p/'scenes'/'manifest.json',[{'file':'scenes/normalized.mp4'}]*2)
            assembled=pr.assemble(p,'scenes/manifest.json',None)
            self.assertTrue(assembled['ok'])
            self.assertTrue(pr.finish(p,'exports/final.mp4')['passed'])
            (p/'scenes'/'manifest.json').write_text('[]')
            with self.assertRaisesRegex(pr.JobError, 'girdileri değişti'):
                pr.finish(p,'exports/final.mp4')
            pr.write_json(p/'script'/'words.json',{'words':[{'word':'Test','start':0.1,'end':0.6}]})
            q2={'id':'captions','operation':'subtitles','source':'script/words.json','output':'scenes/text.ass'}
            part=wu.prepare(p,q2);self.assertEqual(part['selected']['id'],'captions');self.assertIn('Skill: subtitles',part['context']['text'])
            self.assertIn('Dialogue:',Path(wu.execute(p,q2)['output']).read_text(encoding='utf-8'))
            for bad in ({**q,'source':'script/words.json'},{**q,'duration':3},{**q,'output':'parts/.receipts/fake.mp4'},{**q,'output':'scenes/wrong.wav'}):
                with self.assertRaises(pr.JobError):wu.execute(p,bad)

    def test_mix_and_captions_reach_final(self):
        import work_units as wu
        with tempfile.TemporaryDirectory() as tmp, patch.dict(os.environ, {"GENSTUDIO_JOB_HOME":tmp,"GENSTUDIO_PROJECTS_DIR":"","GENSTUDIO_PROJECTS_REMOTE":""}):
            p=Path(pr.prepare(dict(kind="video",id=str(uuid.uuid4()),brief="Assembly regression",genre="hybrid",aspect="9:16",durationSeconds=2))["workspace"])
            for name,hz in [("speech",330),("bed",440),("effect",880)]:
                pr.run(["ffmpeg","-v","error","-f","lavfi","-i",f"sine=f={hz}:d=2:r=48000",p/f"audio/{name}.wav"])
            plan=p/"audio/events.json"
            q=dict(id="mix",operation="audio",source="audio/speech.wav",music="audio/bed.wav",sfx_plan="audio/events.json",output="audio/mixed.wav")
            pr.write_json(plan,[dict(file="../../outside.wav",at_sec=0.5)])
            with self.assertRaisesRegex(pr.JobError,"Proje dışı"):
                wu.execute(p,q)
            pr.write_json(plan,[dict(file="effect.wav",at_sec=0.5,gain_db=-4)])
            mixed=wu.execute(p,q)["output"]
            pr.run(["ffmpeg","-v","error","-f","lavfi","-i","color=c=black:s=270x480:r=30:d=2","-threads","1",p/"scenes/clip.mp4"])
            pr.write_json(p/"scenes/list.json",[dict(file="scenes/clip.mp4")])
            pr.write_json(p/"script/w.json",dict(words=[dict(word="Merhaba",start=0.1,end=1.2)]))
            sub=wu.execute(p,dict(id="titles",operation="subtitles",source="script/w.json",output="scenes/text.ass"))["output"]
            v=wu.execute(p,dict(id="cut",operation="assemble",source="scenes/list.json",audio="audio/mixed.wav",captions="scenes/text.ass",output="exports/final.mp4"))["video"]
            self.assertTrue(any(x["codec_type"]=="audio" for x in pr.probe(v)["streams"]))
            import subprocess
            import numpy as np
            samples = np.frombuffer(subprocess.check_output(["ffmpeg","-v","error","-i",v,"-vn","-ac","1","-ar","48000","-f","f32le","-"]),dtype="<f4")
            def amplitude(at, hz):
                section = samples[int(at*48000):int(at*48000)+12000]
                spectrum = np.abs(np.fft.rfft(section * np.hanning(len(section)))) / len(section)
                return max(spectrum[round(hz/4)-1:round(hz/4)+2])
            for hz in (330,440,880):
                self.assertGreater(amplitude(0.7,hz),0.0001)
            self.assertGreater(amplitude(0.7,880), 10*amplitude(0.1,880))
            def bright(t):
                data=subprocess.check_output(["ffmpeg","-v","error","-ss",t,"-i",v,"-frames:v","1","-pix_fmt","gray","-f","rawvideo","-"])
                return sum(b>100 for b in data)
            self.assertGreater(bright("0.6"),100)
            self.assertEqual(bright("1.8"),0)

    def test_voice_floor_measured_without_padding(self):
        import numpy as np
        from voice_pipeline import measure_floor_stats
        from production_gate import check_audio_report
        with tempfile.TemporaryDirectory() as tmp:
            p=Path(tmp); (p/'audio').mkdir()
            f=p/'audio'/'clean.wav'
            # Continuous low-level noise during the source, appended silence
            # would falsely pass the old percentile gate.
            rng=np.random.default_rng(5)
            x=np.concatenate([rng.normal(0,0.004,48000),np.zeros(48000*3)])
            with wave.open(str(f),'wb') as w:
                w.setnchannels(1);w.setsampwidth(2);w.setframerate(48000);w.writeframes((x*32767).astype('<i2').tobytes())
            self.assertLessEqual(measure_floor_stats(str(f))['noise_floor_p10_db'],-80)
            self.assertGreater(measure_floor_stats(str(f),duration=1)['noise_floor_p10_db'],-80)
            pr.write_json(p/'audio'/'voice_report.json',{'noise_gate_passed':True,'spoken_duration_sec':1,'clean_voice':{'path':str(f),'sha256':pr.sha(f)}})
            self.assertTrue(check_audio_report(str(p)))
            with f.open('ab') as out: out.write(b'tamper')
            self.assertTrue(check_audio_report(str(p)))

    def test_helper_trim_keeps_silent_margins(self):
        with tempfile.TemporaryDirectory() as tmp:
            p=Path(tmp); raw=p/'raw.wav'; out=p/'trim.wav'
            # Synthetic segments only: testing exact silence boundaries.
            import numpy as np
            rate=48000
            def tone(sec): return (np.sin(2*np.pi*440*np.arange(round(rate*sec))/rate)*4000).astype('<i2')
            x=np.concatenate([tone(.5),np.zeros(rate//2,dtype='<i2'),tone(1),np.zeros(rate//2,dtype='<i2'),tone(.5)])
            with wave.open(str(raw),'wb') as w:
                w.setnchannels(1);w.setsampwidth(2);w.setframerate(rate);w.writeframes(x.tobytes())
            pr.trim_wrapped(raw,out)
            duration=float(pr.probe(out)['format']['duration'])
            self.assertAlmostEqual(duration,1.5,places=2)

    def test_doctor_no_credentials_or_remote(self):
        with patch.dict(os.environ, {}, clear=True), patch.object(pr, "load_genstudio_env"), patch.object(pr, "mount_root", return_value=None), patch.object(pr, "remote_root", return_value=None):
            result = pr.doctor()
            self.assertFalse(result["ready"])
            self.assertFalse(result["gemini_auth"])
            self.assertFalse(result["drive_roundtrip"])
            self.assertEqual(result["paid_generation_calls"], 0)

    def test_doctor_roundtrip_protocol(self):
        from types import SimpleNamespace
        import urllib.request
        calls, saved = [], {}
        def fake_rclone(args, **kwargs):
            calls.append(args)
            if args[1] == "copyto":
                saved[args[3]] = Path(args[2]).read_bytes()
                return SimpleNamespace(returncode=0, stdout=b"")
            if args[1] == "cat":
                return SimpleNamespace(returncode=0, stdout=saved[args[2]])
            if args[1] == "deletefile":
                saved.pop(args[2])
                return SimpleNamespace(returncode=0, stdout=b"")
            raise AssertionError(args)
        class Response(io.BytesIO):
            def __enter__(self): return self
            def __exit__(self, *args): self.close()
        with patch.dict(os.environ, {"GEMINI_API_KEY": "fixture-not-real"}, clear=True), patch.object(pr, "load_genstudio_env"), patch.object(pr, "mount_root", return_value=None), patch.object(pr, "remote_root", return_value="gdrive:GenStudio/Projects"), patch.object(pr.shutil, "which", return_value="/fixture/bin"), patch.object(pr.subprocess, "run", side_effect=fake_rclone), patch.object(urllib.request, "urlopen", return_value=Response(b'{"models":[]}')) as request:
            result = pr.doctor()
            self.assertTrue(result["ready"])
            self.assertEqual(result["paid_generation_calls"], 0)
            self.assertNotIn("fixture-not-real", json.dumps(result))
            self.assertEqual(request.call_args.args[0].get_method(), "GET")
            self.assertEqual([x[1] for x in calls], ["copyto", "cat", "deletefile"])
            self.assertTrue(calls[0][3].startswith("gdrive:GenStudio/Projects/.genstudio-connection-"))
            self.assertFalse(saved)

    def test_clone_api_wire_format(self):
        voice='voice_fixture_not_real'
        body=tts.interaction_payload('Test metni.',voice,'Natural','gemini-3.8-flash-tts')
        self.assertEqual(body['generation_config']['speech_config'][0]['voice'],voice)
        self.assertEqual(body['input'][0]['content'][0]['text'],'Test metni.')
        self.assertEqual(body['input'][0]['content'][0]['annotations'][0]['style'],'Natural')
        buf=io.BytesIO()
        with wave.open(buf,'wb') as f: f.setnchannels(1);f.setsampwidth(2);f.setframerate(24000);f.writeframes(b'\0\0'*2400)
        wav=buf.getvalue()
        response={'steps':[{'type':'model_output','content':[{'type':'audio','data':base64.b64encode(wav).decode()}]}]}
        self.assertEqual(tts.interaction_audio(response),wav)
        with self.assertRaises(RuntimeError): tts.interaction_audio({'steps':[]})

if __name__=='__main__':unittest.main(verbosity=2)
