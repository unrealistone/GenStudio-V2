---
name: genstudio-visuals
description: >-
  Anti-AI-slop visual asset generation, illustration chaining, 2.5D/3D scene
  preparation, and deterministic motion graphics with HyperFrames (HTML/GSAP)
  and FFmpeg. Use for title cards, editorial motion graphics, overlays,
  data visualizations, documentary collages, and custom visual metaphors.
---

# Slop-Karşıtı Görsel Üretim ve Motion Graphics

GenStudio'da "kodla boş yuvarlak kutu + ikon + neon gradyan" üretmek kesinlikle başarısızlık sayılır. Profesyonel görünümün temeli **kilitli marka çerçevesi + gerçek görsel malzeme + ölçülü, ağırlıklı hareket** üçlüsüdür.

## 1. Başlamadan Önce Kilit
1. Aktif projenin `brands/<marka>/BRAND.md` dosyasını oku. Palet, tipografi, doku ve **yasaklar listesi** kesin sınırdır.
2. Video türüne uygun görsel dili seç (hepsini her videoda kullanma):
   - **Özgün illüstrasyon / sahne nesneleri:** Mevcut aboneliğin yerleşik görsel üreticisiyle (Antigravity `image-generator` veya Codex `image_gen` / `gpt-image-2` — ek API ücreti yok).
   - **Belgesel / hikâye / essay:** Gerçek yasal arşiv fotoğrafları, belgeler, haritalar (Internet Archive, Wikimedia Commons, Pexels) + gerektiğinde 2.5D derinlik/paralaks (DepthFlow / Blender) veya 3D sahneler (Blender).
   - **Veri grafiği, tipografi, ekran vurgusu:** HyperFrames (Apache 2.0, HTML/CSS/GSAP) veya gerektiğinde Blender/Motion Canvas/Manim.

## 2. Tutarlı Gerçek Görsel Üretimi (Referans Zinciri)
- Boş CSS çizimleri yerine sahneye anlam katan gerçek illüstrasyonlar, objeler veya ortam görselleri üret.
- **Stil tutarlılığı:** İlk onaylı stil/karakter görselini "referans rehberi" yap; sonraki sahne görsellerini bu referans görseli ve gerekiyorsa önceki sahneyi ekleyerek üret.
- **Şeffaf katman çıkarma:** Hareketlendirilecek karakter/obje görsellerini düz tek renk arka plan (chroma-key veya temiz açık zemin) üzerinde üretip yerel Python/PIL scriptiyle arka planını temizle ve kenarlarını gözle kontrol et.
- **Doğrulama:** Üretilen her görsel dosyası boyut ve görsel içerik olarak mutlaka gözle kontrol edilir; bozuk/alakasız çıktı asla sahneye konmaz.

## 3. HyperFrames (HTML + GSAP) ile Hareketlendirme Kuralları
- **Deterministik zaman çizelgesi:** Her sahne `paused: true` GSAP zaman çizelgesiyle kareden kareye deterministik çalışır (`Date.now()`, `Math.random()` yasak).
- **Gerçek fizik ve ölçülülük:**
  - Robotik sabit hızlı (`linear`) girişler yasak; ağırlıklı easing (`power3.out`, `expo.out` veya kontrollü yay/spring) kullan.
  - Sürekli hareket eden kalabalık ekran yerine sakin, bilinçli, anlatıma hizmet eden vurgu hareketleri kullan.
  - Bir sahne sabit durduğunda daha güçlüyse gereksiz animasyon ekleme.
- **Doku ve atmosfer:** Steril dijital görüntüyü kırmak için marka çerçevesine uygun sabit tohumlu (`seed`) hafif SVG film/kâğıt greni (`opacity` 0.03–0.06) ve yumuşak vinyet kullan. Tohum sabit olmalı ki kareler arasında titreme olmasın.
- **Ekran kaydı üzerinde yerleşim:** Ekranda faydalı bilgi varken bütün ekranı kapatma. Önce o zaman noktasının karesini FFmpeg ile çıkarıp gözle bak; şeffaf katmanlı (alpha `.mov`/`.webm`) başlık, vurgu veya bilgi grafiğini ekranın boş güvenli bölgesine yerleştir.

## 4. Referans Videodan Öğrenme
Kullanıcı beğendiği bir referans video verirse birebir taklit etmek yerine kritik sahne karelerini çıkarıp kompozisyon oranlarını, yazı hiyerarşisini, kesim ritmini ve renk/doku dengesini analiz ederek prensip çıkar.
