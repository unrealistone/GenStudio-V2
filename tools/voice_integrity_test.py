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
if __name__=='__main__':unittest.main()
