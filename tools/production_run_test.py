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
            # Test actual technical verification and absence-of-review rejection.
            pr.write_json(p/'02_storyboard_engines.json',{'carrier_element':'test only','scenes':[{'engine':'motion-kit','source_type':'synthetic-test','visual_intent':'color A'},{'engine':'motion-kit','source_type':'synthetic-test','visual_intent':'color B'}]})
            with self.assertRaises(pr.JobError): pr.finish(p,'exports/final.mp4')
            self.assertFalse((p/'critic'/'job_delivery.json').exists())
            # Test-only review fixture for the technical path. No real reviewer claim.
            pr.write_json(p/'04_independent_critic.json',{'verdict':'PASS','author_agent':'fixture-author','reviewer_agent':'fixture-reviewer','video_sha256':pr.sha(v)})
            done=pr.finish(p,'exports/final.mp4')
            self.assertTrue(done['passed']);self.assertEqual(done['sha256'],pr.sha(v));self.assertFalse(done['driveVerified'])
            # A local test must not masquerade as successful Drive synchronization.
            pr.write_json(p/'job.json',{**pr.read_json(p/'job.json'),'drive':True,'transport':{'mode':'connector','folder':p.name,'remote':None}})
            done=pr.finish(p,'exports/final.mp4');self.assertFalse(done['driveVerified']);self.assertIn('next',done)
            # A changed file cannot use an old review.
            with v.open('ab') as f: f.write(b'changed-test-file')
            with self.assertRaises(pr.JobError): pr.finish(p,'exports/final.mp4')
            self.assertFalse((p/'critic'/'job_delivery.json').exists())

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
