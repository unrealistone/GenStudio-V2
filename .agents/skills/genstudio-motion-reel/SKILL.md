---
name: genstudio-motion-reel
description: Beat-driven motion graphics showreels, kinetic typography, shape morph, procedural shader and 3D motion, timed UI choreography, electronic scores and audiovisual reference analysis.
---

# Beat-driven motion showreel

Görsel ve müzikal kararları ortak, mutlak zaman ekseni üzerinden kur. Her vuruşun zamanı beat × 60 / BPM; kare ve sample sınırlarını bu zamandan ayrı ayrı hesapla. BPM, süre, oran, paletteki renkler ve sahne sırası brief'ten gelir. Referansın sahne işlevlerini değerlendir ve projenin kendi motiflerini çiz.

## Araç seçimi

- GiveMotion, HyperFrames/GSAP ve Remotion mevcut güçlü DOM/SVG, tipografi ve UI adaylarıdır. FT-Motion'ın Canvas reçetelerini, Bézier hareketi, temporal trail, şekil morph, squash/stretch ve procedürel 3D için karşılaştır. Kayıtlı FT-Motion, HyperFrames ve ReelForge GPU render seçimleri için `production_run.py catalog` kullan. HyperFrames seçildiyse [yerel HTML kontratını](../../../engine/hyperframes/README.md) kullan.
- FT-Motion girişinde JSON içindeki scene modülünün `draw(ctx,t,api)` fonksiyonu gerçek sahneyi kurar. `api.beat`, `api.at`, `cubicBezier`, `spring`, `morphPath` ve `easingGraph` gibi yerel engine fonksiyonlarını gerektiğinde seç. Üç boyutlu düzen gerekiyorsa `engine/three.js` içindeki Three.js entegrasyonunu kullan. Ayrıntılar [FT-Motion](../../../engine/ft-motion/README.md).
- Raymarch, shader tabanlı SDF ve yüksek sayıda prosedürel grafik için ReelForge GPU'nun GLSL fragment renderı uygun. Native GPU availability kontrolünü ve gerçek renderı kullan. Türkçe metin için atlas kapsamını ve kareleri doğrula. Ayrıntılar [ReelForge GPU](../../../engine/reelforge-gpu/README.md).
- Kinetik tipografi, gerçek kullanıcı arayüzü akışı ve hızlı grafik kartları için video-shotcraft motion card, HyperFrames Motion Reel, garden-skills showreel ve gongnyang ReelForge fragment kaynaklarından ilgili reçete seç. [Reçete kılavuzu](../../../playbooks/motion-design/motion-reel-recipes.md).
- Motionsmith'te aynı/farklı sayfada zaman arama determinism kontrolü, fiziksel shutter ve render sonrası frame strip denetimi uygula. Kayıtlı motion-analysis operatorü Mort1d visual beat analizi ve Motionsmith audio onset ölçümünü birleştirir; loop-analysis istenen seamless loop'u da ölçer. [Motion review](../../../engine/motion-review/README.md).

## Ortak ses ve hareket

Sahne sınırı, eylem anı, ritmik vuruş ve yarım vuruşu proje zaman çizelgesinde aynı kaynaktan üret. Görsel/işitsel event'ler kare sayısına kümülatif yuvarlanmamalı.

Özgün elektronik müzik isteniyorsa FT-Motion DSP'nin kick, bass, snare, hat, pad, pluck ve bell seslerini beat konumları ile `score` operation üzerinden üret. Bu seçim müzikal sentezdir. Gerçek dünya ortam sesi, foley ve gerçekçi ses efekti kayıtlı/ticari güvenli malzemelerden gelir. Üretilen skor, diğer sesler gibi GenStudio miksine girer.

## Uygulama kontrolü

- Sahne ve sesin vuruşları mutlak zaman ekseninde mi, proje FPS değeri assemble aşamasına taşındı mı?
- Önce ve sonra pozlar arasında yön, şekil merkezi ve okunabilirlik kontrol edildi mi?
- Temas/sıçrama, hareketli easing eğrisi veya UI state aynı gerçek fonksiyonu/zamanı kullanıyor mu?
- Kısa kartlarda sert kesim, hareket içi temporal blur'dan ayrı mı değerlendirildi?
- Otomatik check, üç zaman örneği ve son MP4 decode/ses ölçümü gerçek çıktıya uygulandı mı?
