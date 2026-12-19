"""Deterministic creative compiler tests; no provider, renderer, or paid calls."""
from pathlib import Path
from unittest import TestCase, main
from unittest.mock import patch
import copy
import hashlib
import json
import tempfile
import types
import sys

# Isolate the shared unit boundary, use real filesystem and bytes. The full
# runner/hook tests exercise the actual integration separately.
class JobError(RuntimeError):
    pass


def inside(project, value, must_exist=True):
    p = (Path(project) / value).resolve(strict=must_exist)
    if not p.is_relative_to(Path(project).resolve()):
        raise JobError('outside project')
    return p


def sha(p):
    return hashlib.sha256(Path(p).read_bytes()).hexdigest()


def write_json(p, obj):
    Path(p).write_text(json.dumps(obj, ensure_ascii=False), encoding='utf-8')


def read_json(p):
    return json.loads(Path(p).read_text(encoding='utf-8'))


class CreativeTests(TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.p = Path(self.temp.name).resolve()
        (self.p / 'script').mkdir()
        (self.p / 'BRIEF.md').write_text('Sahi için haber metni.', encoding='utf-8')
        (self.p / 'script/material.md').write_text('Somut olay: aynı uygulamada erişim ülkeden ülkeye değişiyor.', encoding='utf-8')
        (self.p / 'script/style_context.md').write_text('Onaylı örnek: somut olayla başla, rapor dili kullanma.', encoding='utf-8')
        write_json(self.p / 'claims.json', [{'text':'fixture'}])
        self.j = {'id':'one-job','brief':'Sahi için haber metni.','news':True,'phase_contexts':{'script':{'path':'script/style_context.md'}}}
        self.calls = []
        pr = types.SimpleNamespace(JobError=JobError, inside=inside, sha=sha, write_json=write_json, read_json=read_json, job_at=lambda project:(self.p,self.j))
        wu = types.SimpleNamespace(read_part=lambda p,q:copy.deepcopy(q), select=lambda q:({'id':q['operation']}, []), execute=self.operator)
        self.mock = patch.dict(sys.modules, {'production_run':pr,'work_units':wu})
        self.mock.start()
        self.addCleanup(self.mock.stop)
        import creative_work
        self.cw = creative_work

    def operator(self, p, q, *, _compiled=False):
        self.assertTrue(_compiled)
        self.calls.append((q, (p / q['source']).read_text(encoding='utf-8')))
        return {'ok':True,'output':q['output']}

    def story(self):
        basis = [{'source':'script/material.md','quote':'erişim ülkeden ülkeye değişiyor'}, {'source':'script/style_context.md','quote':'somut olayla başla'}]
        opts = []
        for ident, hook in [('a','ABD ile Türkiye arasında erişim farkı var.'),('b','Aynı uygulama, iki farklı sonuç.'),('c','Ülke değişince asistan da değişiyor.')]:
            opts.append({'id':ident,'direction':'Açılıştan nedene ve sonuca geç.', 'basis':basis, 'artifact':{'format':'story','path':'01_story_radio.json','segments':[{'id':'opening','literal':hook},{'id':'why','direction':'Kararın sebebi.'},{'id':'end','direction':'Hikâyenin sonucu.'}], 'metadata':{'genre':'news','channel':'teknoloji','acts':['a','b','c']}}})
        return {'id':'story','operation':'creative','phase':'script','goal':'Doğal Türkçe haber','candidates':opts,'selected':'b'}

    def test_selected_opening_and_order_are_real_output(self):
        decision = self.cw.prepare(self.p,self.story())
        self.assertEqual(decision['producer_input']['id'],'b')
        self.assertFalse((self.p/'01_story_radio.json').exists())
        r = self.cw.execute(self.p, {'id':'story','operation':'creative','fills':{'end':'Sonuç.', 'why':'Sebep.'}})
        story = read_json(self.p/'01_story_radio.json')
        self.assertEqual(story['radio_cut_text'],'Aynı uygulama, iki farklı sonuç.\n\nSebep.\n\nSonuç.')
        self.assertEqual(story['hook'],'Aynı uygulama, iki farklı sonuç.')
        self.assertEqual(r['sha256'],sha(self.p/'01_story_radio.json'))
        self.assertTrue(self.cw.story_current(self.p))
        (self.p/'01_story_radio.json').write_text('{}',encoding='utf-8')
        self.assertFalse(self.cw.story_current(self.p))

    def test_bad_basis_duplicate_opening_and_unsafe_path(self):
        for field in ('basis','opening','path'):
            plan = self.story()
            if field == 'basis': plan['candidates'][1]['basis']=[{'source':'script/material.md','quote':'fabricated'}]
            if field == 'opening': plan['candidates'][2]['artifact']['segments'][0]['literal']=plan['candidates'][1]['artifact']['segments'][0]['literal']
            if field == 'path': plan['candidates'][0]['artifact']['path']='../outside'
            with self.subTest(field=field), self.assertRaises(JobError): self.cw.prepare(self.p,plan)

    def test_no_substitution_after_selection(self):
        self.cw.prepare(self.p,self.story())
        for args in [{'fills':{'why':'x','end':'y','opening':'override'}}, {'fills':{'why':'x'}},{'fills':{'why':'x','end':'y'},'selected':'a'}]:
            with self.assertRaises(JobError): self.cw.execute(self.p,{'id':'story','operation':'creative',**args})
        self.assertFalse((self.p/'01_story_radio.json').exists())
        (self.p/'script/material.md').write_text('changed',encoding='utf-8')
        with self.assertRaises(JobError): self.cw.execute(self.p,{'id':'story','operation':'creative','fills':{'why':'x','end':'y'}})

    def test_visual_uses_same_mechanism_and_real_selected_operator_input(self):
        q = {'id':'scene','operation':'creative','phase':'visual','goal':'Bir sahne','selected':'layout','candidates':[{'id':'layout','direction':'Tek odaklı kadraj','basis':[{'source':'BRIEF.md','quote':'Sahi'}],'artifact':{'path':'scenes/scene.html','separator':'','segments':[{'id':'opening','literal':'<main style="color:red">'},{'id':'body','direction':'Görsel ve hareket'},{'id':'end','literal':'</main>'}]},'operator':{'id':'render','operation':'render','source':'scenes/scene.html','output':'exports/scene.mp4'}}]}
        self.cw.prepare(self.p,q)
        self.cw.execute(self.p,{'id':'scene','operation':'creative','fills':{'body':'<img>'}})
        self.assertEqual(self.calls,[(q['candidates'][0]['operator'],'<main style="color:red"><img></main>')])

    def test_bound_values_are_the_producer_input(self):
        q = self.story()
        # Exercise the same compiler without a news material fixture gate.
        self.j.update(workflow=2, news=False)
        q["candidates"] = q["candidates"][:1]
        q["selected"] = "a"
        candidate = q["candidates"][0]
        # A quoted specialist example without an actual bound value is rejected.
        with self.assertRaises(JobError):
            self.cw.prepare(self.p, q)
        candidate["basis"][1]["value"] = "Gerçek olaydan türetilen giriş."
        candidate["artifact"]["segments"][0] = {"id":"opening","from_basis":[1]}
        result = self.cw.prepare(self.p, q)
        self.assertEqual(result["producer_input"]["artifact"]["segments"][0]["literal"],
                         "Gerçek olaydan türetilen giriş.")
        self.cw.execute(self.p, {"id":"story","operation":"creative",
                                 "fills":{"why":"Sebep.","end":"Sonuç."}})
        self.assertTrue(read_json(self.p/"01_story_radio.json")["radio_cut_text"].startswith(
            "Gerçek olaydan türetilen giriş."))

    def test_conflicting_bound_values_are_not_compiled(self):
        q=self.story()
        c=q["candidates"][0]
        c["basis"][0]["value"]="Bir"
        c["basis"][1]["value"]="İki"
        c["artifact"]["segments"][0]={"id":"opening","from_basis":[0,1]}
        with self.assertRaises(JobError):
            self.cw.prepare(self.p,q)

    def test_only_exact_user_fixed_opening_can_skip_alternatives(self):
        q=self.story();q['candidates']=q['candidates'][1:2];opening=q['candidates'][0]['artifact']['segments'][0]['literal'];q['fixed_opening']=opening
        with self.assertRaises(JobError): self.cw.prepare(self.p,q)
        self.j['brief']+=' Giriş aynen: '+opening
        self.cw.prepare(self.p,q)

if __name__ == '__main__':
    main()
