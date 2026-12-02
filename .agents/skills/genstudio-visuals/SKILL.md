---
name: genstudio-visuals
description: >-
  Multi-engine anti-slop visual production: high-res public-domain archive fetch
  (Met, Art Institute of Chicago, Wikimedia original, LoC, NASA), hard asset
  quality gates, illustration reference chains, chroma-key alpha cutouts, and
  genre-appropriate rendering (HyperFrames, Motion-Kit, Manim, Remotion, Map-Kit).
---

# Çoklu Motorlu, Slop-Karşıtı Görsel Üretim

GenStudio'da tek bir stil veya tek bir motor dayatılmaz; ancak **"pikselli küçük fotoğrafı 2x büyütmek"**, **"boş yuvarlak HTML kartları"** ve **"marka dışı rastgele süslemeler"** kesinlikle başarısızlık sayılır.

## 1. Başlamadan Önce Kilit
1. Aktif `brands/<marka>/BRAND.md` dosyasını oku.
2. `route_project.py` çıktısındaki motoru ve ilgili `playbooks/*.md` kılavuzlarını oku:
   - **2D Motion / Tipografi / Belgesel / Overlay:** `HyperFrames` + `engine/motion-kit/genstudio-kit.js` (GSAP + Rough.js + D3, Apache-2.0/MIT)
   - **Editoryal Harita:** `engine/map-kit/route_map_template.html` (offline D3/SVG) veya gerektiğinde MapLibre GL + `playbooks/map-animation/map-animation.md`
   - **Matematik / Geometri / Algoritma:** `Manim Community` (`engine/manim-kit/starter_scene.py`, MIT, CPU Cairo) + `playbooks/manim-math-geometry/manim.md`
   - **React / SaaS / Dinamik UI:** İhtiyaç varsa `engine/remotion-kit/` (3 kişiye kadar ücretsiz lisans sınırını gözet)
   - **Özgün / Sinematik / Modern Konu Görselleri:** Yerel GPU gerektirmeden `tools/image_cloud.py` (Cloudflare Workers AI veya Google Gemini Image — anahtarlar `tools/env_loader.py` ile Google Drive `GenStudio/.env` dosyasından otomatik okunur; hem `16:9` hem `9:16` destekler) veya mevcut aboneliğin yerleşik görsel üreticisi (ek ücret yok).
   - **Tarayıcı GPU 3D / 2.5D Sinema & Harita Render:** Ağır 3D yazılımları (Blender) veya MCP yerine `tools/render_webgl.mjs` (`Three.js` / `MapLibre GL JS`) ve gerektiğinde `tools/depth_map.py` + `engine/motion-kit/parallax_25d.html` kullan.

## 2. Yüksek Çözünürlüklü Kaynak Toplama ve Sert Kalite Kapısı (Zorunlu)
1. **Konuya uygun kaynak seç:**
   - **Tarihi / arşiv konuları:** Açık arşivlerden sadece tam çözünürlüklü orijinal görsel çek:
     ```bash
     python tools/media_fetch.py "<ingilizce arama>" <assets_dir> --sources cleveland,wikimedia,nasa,loc --min-width 1920
     ```
   - **Modern konular (şirket, finans, teknoloji, güncel anlatım vb.):** Müze arşivine sıkışma; doğrulanmış açık medya, resmi marka/kurum görselleri, gerçek veri grafikleri ve `tools/image_cloud.py` ile üretilmiş tutarlı görselleri birleştir.
   - **Stil vs. hareket/kurgu ayrımı:** Görsel dil (renk/tema) marka profilinden ve konudan gelir; hareket, geçiş ve kurgu kalitesi her konuda aynı yüksek standartta tutulur.
2. **Render öncesi sert kalite kapısından geçir:**
   ```bash
   python tools/asset_gate.py <assets_dir> --min-width 1920 --zoom 1.15
   ```
   Kapıdan geçmeyen düşük çözünürlüklü görselleri büyütmeye/yamamaya çalışma; daha yüksek çözünürlüklü kaynak bul veya özgün illüstrasyon üret.
3. **Şeffaf obje çıkarma (gerektiğinde):**
   ```bash
   python tools/chroma_key.py <raw_prop.png> <assets/prop_alpha.png> --mode green
   ```

## 3. Referans Zinciri ve Render Öncesi Önizleme Kapısı
- **Stil tutarlılığı:** İlk onaylı illüstrasyonu "Asset Bible" kabul et; sonraki sahneleri bu görseli referans vererek üret.
- **Önizleme tahtası:** Tüm görselleri tek bakışta onaylatmadan ağır video render alma:
  ```bash
  python tools/preview_frames.py --images-dir <assets_dir> <preview_dir>
  ```
- **HyperFrames kuralları:** `Date.now()` / `Math.random()` / `tl.call()` DOM mutasyonu yasak. Deterministik `paused: true` GSAP zaman çizelgesi ve sabit tohumlu (`seed`) hafif doku kullan (`engine/motion-kit/genstudio-kit.js`).

## 4. Editoryal Belgesel ve Anlatı Motion Graphics İlkeleri
- **İlkel çizim yasağı:** Gerçek görsel, illüstrasyon veya gerçek coğrafi harita verisi yerine ham dikdörtgen/şekil ya da elle uydurulmuş kaba poligon çizme.
- **Motor ve araç seçimi (cihaz bağımsız):** Yerel ortamda kurulu bir kompozisyon motoru (`Motionsmith` veya `HyperFrames + GSAP`) ile ilerle; yerel motor eksikse ham şekil çizimine kaçmak yerine önce kurulum onayı iste ya da mevcut kurulu motoru aynı görsel standartta kullan. Harita gereken sahnelerde gerçek coğrafi veri (`MapLibre GL JS` + yükselti verisi), katmanlı objelerde arka planı temizlenmiş şeffaf kesimler (`rembg` ile `u2net` CPU modeli) kullan. Kullanıcı özellikle istemedikçe ağır 3D yazılımları (ör. Blender) veya MCP kullanma; hafif tarayıcı/WebGL (`Three.js`) tercih et.
- **Bağlam ve kesim doğrulaması:** Dış kaynaklı görsellerde konuya veya döneme aykırı yabancı unsurlar varsa ham hâliyle kullanma; görseli ele veya kesimle temizleyip gözle doğrula.
- **Hız ve revizyon disiplini:** Aşırı büyük görselleri render öncesi ekrandaki hedef boyutuna ölçekle, hareket bulanıklığını yalnızca hızlı geçiş anlarında kullan, revizyonlarda tüm video yerine yalnızca değişen bölümleri yeniden render et. Motor hız ölçümleri ve teknik notlar için gerekirse `knowledge/README.md` üzerinden `AI Brain` uzmanlık arşivine bak.
