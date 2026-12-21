# Beat-senkron motion reel teknikleri

Bu kılavuz GenStudio'nun önceki motion-showreel rotasını tamamlar. Aşağıdaki kaynakların yöntemlerini proje hedeflerine göre seç; bağlantılardaki filmlerin metin, marka ve grafik varlıklarını kopyalama.

| İş parçası | Kullanılabilir yöntem | Asıl kaynak |
|---|---|---|
| Ortak zaman saati | Paused timeline/pure time, (b(n)=60n/BPM), mutlak event sınırı, offline ses | [Sunwood Motion Reel](https://github.com/Sunwood-ai-labs/hyperframes-motion-reel-skill), [garden-skills showreel](https://github.com/ConardLi/garden-skills/tree/main/skills/motion-showreel) |
| Şekil morph | Kontur uyumu, eş örnekli radyal path, eski pozları t−Δt ile çizme, spring | Yerel FT-Motion core/fx, [Template 02](https://github.com/lumian2015/opus-5-5-video-templates/tree/main/templates/02-showreel-kinetic) |
| Easing grafiği | Kübik Bézier'de x'i çöz, y'yi hesapla, noktanın x/y konumu ve velocity grafiğini ortak fonksiyona bağla | Yerel FT-Motion recipes, [Motion Canvas](https://github.com/motion-canvas/motion-canvas) |
| Tipografi | Maskeli harf/glyph, variable width axis, tracking, ağırlıklı ease, okunma süresi | [Template 02](https://github.com/lumian2015/opus-5-5-video-templates/tree/main/templates/02-showreel-kinetic), [motionmaxxing](https://github.com/Tejashmakwana/motionmaxxing) |
| Geometrik 3D | InstancedMesh, merkezlenmiş grid, tek kamera ve tutarlı toon/outline | Yerel FT-Motion three.js, [Three.js](https://threejs.org/docs/pages/InstancedMesh.html) |
| GPU | SDF, procedural geometry, raymarch, instanced glyph atlas ve temporal accumulation | Yerel ReelForge GPU engine ve reference/cookbook.md |
| UI | Pointer trajectory → hit → state transition, progress ring ve bağlı sayısal state | [video-shotcraft](https://github.com/Vincentwei1021/video-shotcraft), [Claude Motion Studio](https://github.com/megomaged/claude-motion-studio) |
| Mini montage | Her kartı aynı motifin/kompozisyonun farklı pose'u olarak tasarla; yarım vuruşlu kesim gerektiğinde kullanılabilir | [Gongnyang fragment gallery](https://github.com/gongnyang/reelforge/tree/main/skills/reelforge/references/gallery), [code-video-showcase](https://github.com/Moessif/code-video-showcase) |
| Ses | Paylaşılan cue listesi, synth musical hit, ayrı gerçek Foley/SFX, son miks | Yerel FT-Motion DSP, [Tone.js](https://github.com/Tonejs/Tone.js), [DeanSPN motion-reel](https://github.com/DeanSPN/motion-reel), [Earshot](https://github.com/Leonxlnx/earshot) |
| QA | Seek determinism, gerçek transient/visual hit, loop, decoded strip | [Motionsmith](https://github.com/manuvegax/motionsmith), [Mort1d motion-graphics-skills](https://github.com/Mort1d/motion-graphics-skills) |

## Kullanılabilir üretim rotası

Yerel video-shotcraft kaynak kartları (Apache-2.0) doğrudan okunabilir: [text-as-mask](references/video-shotcraft/text-as-mask.md), [type assembly](references/video-shotcraft/type-assembly-moves.md), [type rhythm sync](references/video-shotcraft/type-rhythm-sync.md), [cursor](references/video-shotcraft/collab-cursor-moves.md), [input trigger](references/video-shotcraft/input-trigger-moves.md), [command palette](references/video-shotcraft/command-palette-summon.md), [spectrum morph UI](references/video-shotcraft/spectrum-morph-ui.md), [circle match iris](references/video-shotcraft/circle-match-iris.md), [beat cut](references/video-shotcraft/beat-cut-moves.md), [montage rhythm](references/video-shotcraft/montage-rhythm-moves.md). Karttaki motion parametrelerini projenin kendi varlıklarına ve seçilen motorun API'sine aktar.

1. Referansın sahne zamanlarını, renklerini ve ses onset'lerini ölç. Birden çok detektör farklı shot sayısı verebilir. Raporda kullanılan detektörü belirt.
2. Projeye özel beat listesi ve ortak motif belirle. Örneğin 128 BPM ve 60 fps'de bir vuruş 28,125 kare, 48 kHz ses için 22.500 sample. Bölüm sınırının kareye yuvarlanması mutlak zamandan yapılır. Sürekli 28 kare ekleyerek zaman hesabı yapma.
3. Rota ve registry üzerinden her sahneye uygun araç seç. JSON tabanlı FT-Motion ve ReelForge GPU sahnelerini creative visual üzerinden bağla. HTML tabanlı sahnelerde GiveMotion/web-page/HyperFrames yolunu koru. Her kaynak formatının kendi native contract'ını uygula.
4. Elektronik score gerekiyorsa score operatorünün ürettiği WAV'ı mevcut audio mix işine geçir. Mevcut bir müzik varsa onset/beat analizine dayanan gerçek zamanlar kullan. Gerçek ses kaynaklarını sentezle ikame etme.
5. Frame seek, farklı pozlar, form-topoloji ve okunabilirliği incele. Kontrol edilmiş sahne MP4'lerini normal manifest'e koy. 60 fps tasarlandıysa assemble isteğinde fps=60 belirt. Sert kesimlerin motion blur ölçümünü hareket içindeki blur ile karıştırma; stil uyarılarını sahne amacıyla yorumla.

Bu reçeteler yerel testte FT-Motion 900 karelik sesli reel, GiveMotion 180 karelik shape render, Motionsmith determinism + 180 karelik promo, ReelForge GPU 270 karelik sesli preview ve HyperFrames 0.10.58 üzerinden dokuz render karesiyle ilişkilendirildi. Farklı örnekler aynı girdiyle performans benchmark'ı değildir. Teknik testler yaratıcı kaliteyi tek başına kanıtlamaz.
