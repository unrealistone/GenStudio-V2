---
name: genstudio-pixel
description: >-
  GenStudio HD-2D pixel-art video production skill (pixel video, piksel video,
  pixel art, HD-2D, 16-bit, retro sprite animation, piksel animasyon). Builds
  zero-install GPU-accelerated 1:1, 9:16, or 16:9 pixel-art videos using
  engine/pixel-kit + WebGL2 GLSL ES 3.0 HDR Bloom/Bayer dithering +
  tools/render_webcodecs.mjs, masters real commercial-safe audio, and enforces
  visual critic_pack.py verification.
---

# GenStudio HD-2D Piksel Art Video Üretimi

Bu skill, ağır masaüstü oyun motoru (Godot/Unity/Blender) kurmadan, tamamen yerel GPU + WebCodecs (`tools/render_webcodecs.mjs`) ile her konuda (`1:1`, `9:16`, `16:9`) keskin, sinematik **HD-2D piksel art video** üretmek için kullanılır.

## 1. Ne Zaman Kullanılır?
- Kullanıcı **piksel video / pixel art video / HD-2D / 16-bit / retro animasyon** istediğinde (sinema teaser'ı, tarih, oyun, bilimkurgu, ürün, kısa anlatım fark etmez).
- Önce `python tools/route_project.py --genre pixel-art --aspect <1:1|9:16|16:9>` çalıştır ve `playbooks/pixel-art/pixel-art-video.md` dosyasını oku.

## 2. Çekirdek Üretim Hattı (Sıfır Kurulum, Yerel GPU)
1. **Şablonu Kopyala:** `engine/pixel-kit/starter_scene.html` dosyasını proje klasörüne (`projects/<proje>/index.html`) kopyala.
2. **Tam Sayı Piksel Izgarası (`PS = 4`):**
   - `1:1` (`1080×1080`) → `270×270` piksel ızgarası
   - `9:16` (`1080×1920`) → `270×480` piksel ızgarası
   - `16:9` (`1920×1080`) → `480×270` piksel ızgarası
   - Piksel dünyası `pxCanvas` üzerine çizilir, ana tuvale `ctx.imageSmoothingEnabled = false` ile en yakın komşu (nearest-neighbor) ölçeklenir; keskin tipografi ve ince parıltılar ölçekleme *sonrası* eklenir.
3. **WebGL2 HD-2D Işık ve Doku Geçişi:** `starter_scene.html` içindeki GLSL ES 3.0 shader'ı (HDR Bloom + atmosferik titreşim + Bayer 4×4 dithering + vinyet) konuya göre ayarla (`u_shimmer`, `u_bloom`).
4. **Deterministik GPU Render:**
   ```bash
   node tools/render_webcodecs.mjs --html "projects/<proje>/index.html" --out "projects/<proje>/silent.mp4" --sheet "projects/<proje>/sheet.png" --fps 30 --duration <sure> --width <W> --height <H> --bitrate 8000000 --file-url
   ```
5. **Ses (Ayrı Kalite Standardı):**
   - Gerçekçi darbe/rüzgâr/patlama efektlerini sinüs/gürültü dalgasıyla uydurma (kullanıcı açıkça 8-bit chiptune istemedikçe).
   - Telifsiz gerçek SFX/müzik kullan ve `tools/audio_master.py` ile `48 kHz / -14 LUFS / <= -1.0 dBTP` stereo masterla, FFmpeg ile birleştir.
6. **Zorunlu Görsel Denetim Kapısı:**
   - `python tools/critic_pack.py <final.mp4> <critic_dir>` çalıştır.
   - `contact_sheet.png` ve en az 2 tam çözünürlüklü `keyframe_*.png` dosyasını `read_file` ile gözle kontrol et.

## 3. Kritik Piksel Zanaat Kuralları
- **Dither'lı gökyüzü:** Düz tek renk ya da bulanık CSS gradyan yerine 7–9 tonluk palet + sıralı dither bantları kullan.
- **Dikey gölge kırılması yasak:** Arazi/tepe/dağ sütunlarında tek eşikli `slope > 0 ? a : b` yerine yumuşak RGB eğim geçişi (`drawSmoothRidge`) kullan.
- **Okunaklı siluetler:** Kutu kafa/düz çubuk yerine 1–2 piksel kademeli kapüşon, gövde, araç veya canlı silueti ve ışığa bakan kenarda 1 px rim light çiz.
- **Ölçülü parıltı:** Göz/kıvılcım parıltıları (`12–16 px` yarıçap) silueti yutmamalı.
- **Kırpılmış maske:** Tutulma, gölge veya ışık geçişlerini `px.clip()` ile hedef nesneye sınırla; gökyüzüne veya başka öğelere taşmasın.
- **Temiz final:** Başlık veya kapanış sahnesinde ön plandaki yarışan nesneleri sahneden temizce çıkar.

## Uygulama kontrolü
Bu skill'i uygularken her adımdan önce ve hemen sonra kendine sor; "hayır" dediğin maddeyi devam etmeden düzelt:
- `route_project.py --genre pixel-art` çalıştırılıp `playbooks/pixel-art/pixel-art-video.md` okundu mu?
- Piksel dünyası tam sayı ızgarada (`PS=4`, `imageSmoothingEnabled = false`) + WebGL2 HD-2D shader ile mi üretildi?
- Arazi gölgelerinde dikey kırılma, kutu siluet, taşan maske veya aşırı parıltı yok mu?
- Ses, gerçek telifsiz kayıtlarla `48 kHz / -14 LUFS` masterlandı mı (ve kulak kontrolü notu düşüldü mü)?
- `critic_pack.py` sıfır uyarıyla geçti ve `contact_sheet.png` + `keyframe_*.png` gözle incelendi mi?
