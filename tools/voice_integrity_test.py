import unittest
from voice_integrity import align,crop_bounds

def words(*items):
    return [{'word':w,'start':s,'end':e,'prob':.99} for w,s,e in items]

class IntegrityTests(unittest.TestCase):
    def test_keeps_both_boundaries(self):
        w=words(('Hazırız',.1,.5),('Instinct',.9,1.4),('Amerika’da',1.5,2.1),('kullanamıyosun',2.2,3.1),('Bitti',3.5,3.8))
        bounds,result=crop_bounds('Instinct Amerika’da kullanamıyosun',w,4,True)
        self.assertAlmostEqual(bounds[0],.7)
        self.assertAlmostEqual(bounds[1],3.3)
        self.assertTrue(result['complete'])
    def test_rejects_missing_opening(self):
        w=words(('Hazırız',.1,.5),('WhatsApp’tan',.9,1.4),('kullanamıyosun',1.5,2.1),('Bitti',2.5,2.8))
        with self.assertRaises(ValueError): crop_bounds('Instinct Amerika’da WhatsApp’tan kullanamıyosun',w,3,True)
    def test_rejects_missing_ending(self):
        self.assertFalse(align('Türkiye için durum farklı',words(('Türkiye',0,.4),('için',.5,.7),('durum',.8,1.2)))['complete'])
    def test_standard_spoken(self):
        self.assertTrue(align('yapıyo bi şey',words(('yapıyor',0,.4),('bir',.5,.7),('şey',.8,1.2)))['complete'])
    def test_future_and_person_forms(self):
        self.assertTrue(align('yapıcaz edicez geliyom',words(('yapacağız',0,.4),('edeceğiz',.5,.7),('geliyorum',.8,1.2)))['complete'])
    def test_no_crop_plain(self):
        self.assertEqual(crop_bounds('bir şey',words(('bir',.2,.3),('şey',.4,.7)),1.2,False)[0],(0,1.2))
    def test_no_cut_close_words(self):
        w=words(('Hazırız',.1,.5),('bir',.51,.7),('şey',.8,1.2),('Bitti',1.6,2))
        with self.assertRaises(ValueError): crop_bounds('bir şey',w,2.1,True)
    def test_tolerates_foreign_proper_noun_asr_variants(self):
        res=align('Dune ve Villeneuve ile Chani sahnesi',words(('Dün',0,.3),('ve',.35,.5),('Vilnöv',.55,.9),('ile',.95,1.1),('Çani',1.15,1.5),('sahnesi',1.55,2.0)))
        self.assertTrue(res['complete'])
        self.assertGreaterEqual(len(res['tolerated_proper_nouns']),2)
    def test_still_rejects_wrong_turkish_word(self):
        res=align('kısa bir hikaye başladı',words(('kısa',0,.3),('bir',.35,.5),('araba',.55,.9),('başladı',.95,1.3)))
        self.assertFalse(res['complete'])
    def test_spelling_variants_never_reject_clean_speech(self):
        res=align('OpenAI 15 bin ajan ve %77 oran',words(('Open',0,.2),('AI',.2,.4),('15000',.5,1.0),('ajan',1.1,1.4),('ve',1.5,1.6),('yüzde',1.7,1.9),('77',1.9,2.2),('oran',2.3,2.6)))
        self.assertTrue(res['complete'],res['errors'])
    def test_number_words(self):
        from voice_integrity import number_words
        self.assertEqual(number_words(15000),['on','beş','bin'])
        self.assertEqual(number_words(1000),['bin'])
        self.assertEqual(number_words(365),['üç','yüz','altmış','beş'])
    def test_dropped_word_still_rejected(self):
        res=align('OpenAI yeni ajan modelini duyurdu',words(('Open',0,.2),('AI',.2,.4),('ajan',.5,.8),('modelini',.9,1.2),('duyurdu',1.3,1.6)))
        self.assertFalse(res['complete'])
class VerdictTest(unittest.TestCase):
    def check(self, expected, heard):
        from voice_integrity import verdict
        w=[{'word':x,'start':i,'end':i+.5,'prob':1.0} for i,x in enumerate(heard.split())]
        return verdict(align(expected,w))
    def test_near_miss_is_a_suspect_not_a_block(self):
        ok,suspects=self.check('aralarındaki muhabbet gitgide koyulaşmış','aralarındaki muhabbet gitkite koyulaşmış')
        self.assertTrue(ok)
        self.assertEqual(len(suspects),1)
    def test_missing_word_or_flipped_negation_fails(self):
        self.assertFalse(self.check('bu iş henüz bitmedi','bu iş bitmedi')[0])
        self.assertFalse(self.check('kimse bundan etkilenmediğini söyledi','kimse bundan etkilendiğini söyledi')[0])

if __name__=='__main__':unittest.main()
