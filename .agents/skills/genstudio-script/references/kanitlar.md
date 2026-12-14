# Dayanak (kısa özet)

Tam notlar AI Brain'de: `wiki/Video Üretimi/Metin ve Anlatım/Seslendirme metninde yapay zekâ izi ve Türkçe cümle kuruluşu.md` (araştırma) ve `wiki/Video Üretimi/Metin ve Anlatım/Seslendirme metni deneyleri 2026-12.md` (deney). Kasa erişilemiyorsa bu özet yeterlidir.

| Bulgu | Kaynak | Skill'deki yeri |
|---|---|---|
| Yazarların yapay zekâ metninde en çok düzelttiği şeyler klişe, gereksiz açıklama, süslü dil ve somut ayrıntı eksikliği. Modeller en çok ayrıntı eklemede başarısız. | [Chakrabarty vd., CHI 2025](https://arxiv.org/abs/2409.14509) | Adım 2: ayrıntı kaynaktan gelir |
| Modeller yazı kalitesini karşılaştırmada neredeyse rastgele başarı gösteriyor. | [AI-Slop to AI-Polish, 2025](https://arxiv.org/abs/2504.07532) | Üslup kararı kullanıcıda; ajan yalnız doğruluğu denetler |
| Modelin Türkçesinde kelimeler Türkçe, cümle mimarisi İngilizce: sağa dallanma, "ve" zinciri, tek düze uzunluk, "-mış" yokluğu. | [turkish-humanify](https://github.com/durmazoguzhan/turkish-humanify) (kendi kör testlerinde düzeltilmiş metin 12'de 11 tercih edildi; hakemler model) | Adım 4 |
| Kulak için haber: kaynağı sonuna kadar oku, yazmadan düşün, kaynağı kapatıp anlat, yüksek sesle oku. | [Mervin Block, Writing Broadcast News](https://www.worldradiohistory.com/BOOKSHELF-ARH/Education/Writing-Broadcast-News-Block-1987.pdf) | Adım 2-3, 5 |
| Türkçe konuşma hızı dakikada yaklaşık 125-175 kelime. | [Millî Eğitim 2016](https://dergipark.org.tr/tr/download/article-file/441263) | `script_check.py` süre tahmini (150) |
| Onur Naci Öztürkler: yapay zekânın olduğu gibi yazdığı metinler 1-2 bin, elle düzeltilmişleri 10 bin üstü izlendi (tek deney). | [Video, 17:37-20:05](https://www.youtube.com/watch?v=UyYWh2BcZYA) | Son karar kullanıcıda |
| GenStudio deneyi 2026-12-14: 10 maddelik eleştirmen kör sınamada 5 metnin 4'ünde kullanıcıyla aynı karar; onaylı metni düşürdü; aynı metne turlar arasında farklı karar verdi; 3 haberde 2 turda hiçbir metni geçirmedi. Doğruluk yakalamaları isabetliydi. | AI Brain deney notu | Adım 6: yalnız doğruluk |
| Tek seferde üretim tipiklik yanlılığıyla ortalama/güvenli kalıba çöküyor; çoklu açı üretimi çeşitliliği artırıyor. | [Verbalized Sampling, ICML 2026](https://arxiv.org/abs/2510.01171) | Adım 3: 3 farklı giriş açısı |
| İzleyici "ve sonra" sıralamasında kopuyor; "ama / bu yüzden" çatışması, açık döngü, somut anekdot + anlam anı ve gerçek ödül kapanışı tutmayı ve beğeniyi artırıyor. | George Blackman, Paddy Galloway, Trey Parker & Matt Stone, Ira Glass, Veritasium / Johnny Harris | `references/anlatim-ve-izleyici-tutma.md`, Adım 3–4 |
