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
   - **Özgün 2D İllüstrasyon / Karakter / Obje:** Mevcut aboneliğin yerleşik görsel üreticisi (Antigravity `image-generator` veya Codex `image_gen` — ek ücret yok)

## 2. Yüksek Çözünürlüklü Arşiv ve Sert Kalite Kapısı (Zorunlu)
1. Açık arşivlerden sadece **tam çözünürlüklü orijinal** görsel çek:
   ```bash
   python tools/media_fetch.py "<ingilizce arama>" <assets_dir> --sources cleveland,wikimedia,nasa,loc --min-width 1920
   ```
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
