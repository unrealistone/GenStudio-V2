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

## 1. Göreve Uygun Görsel Yöntem
1. Aktif `brands/<marka>/BRAND.md` dosyasını oku.
2. `route_project.py` önerilerini mevcut araç ve skill'lerle karşılaştır; ilgili `playbooks/*.md` kılavuzlarını oku. Aşağıdakiler seçeneklerdir, zorunlu motor listesi değildir:
   - **2D Motion / Tipografi / Belgesel / Overlay:** `HyperFrames` + `engine/motion-kit/genstudio-kit.js` (GSAP + Rough.js + D3, Apache-2.0/MIT)
   - **Editoryal Harita:** `engine/map-kit/route_map_template.html` (offline D3/SVG) veya gerektiğinde MapLibre GL + `playbooks/map-animation/map-animation.md`
   - **Matematik / Geometri / Algoritma:** `Manim Community` (`engine/manim-kit/starter_scene.py`, MIT, CPU Cairo) + `playbooks/manim-math-geometry/manim.md`
   - **React / SaaS / Dinamik UI:** İhtiyaç varsa `engine/remotion-kit/` (3 kişiye kadar ücretsiz lisans sınırını gözet)
   - **Özgün / Sinematik / Modern Konu Görselleri:** Yerel GPU gerektirmeden `tools/image_cloud.py` (Cloudflare Workers AI veya Google Gemini Image — anahtarlar `tools/env_loader.py` ile Google Drive `GenStudio/.env` dosyasından otomatik okunur; hem `16:9` hem `9:16` destekler) veya mevcut aboneliğin yerleşik görsel üreticisi; kota ve ek ücret olmaması doğrulanır.
   - **Tarayıcı GPU 3D / 2.5D Sinema & Harita Render:** Hafif tarayıcı renderı uygun olduğunda `tools/render_webgl.mjs` (`Three.js` / `MapLibre GL JS`) ve gerektiğinde `tools/depth_map.py` + `engine/motion-kit/parallax_25d.html` kullan.

## 2. Kaynak Toplama ve Kullanım Amacına Göre Kalite
1. **Konuya uygun kaynak seç:**
   - **Tarihi / arşiv konuları:** Açık arşivlerden sadece tam çözünürlüklü orijinal görsel çek:
     ```bash
     python tools/media_fetch.py "<ingilizce arama>" <assets_dir> --sources cleveland,wikimedia,nasa,loc --min-width 1920
     ```
   - **Modern konular (şirket, finans, teknoloji, güncel anlatım vb.):** Müze arşivine sıkışma; doğrulanmış açık medya, resmi marka/kurum görselleri, gerçek veri grafikleri ve `tools/image_cloud.py` ile üretilmiş tutarlı görselleri birleştir.
   - **Stil vs. hareket/kurgu ayrımı:** Görsel dil (renk/tema) marka profilinden ve konudan gelir; hareket, geçiş ve kurgu kalitesi her konuda aynı yüksek standartta tutulur.
2. **Render öncesi sert kalite kapısından geçir:**
   ```bash
   python tools/asset_gate.py <assets_dir> --aspect 16:9 --zoom 1.15
   ```
   Bu tam ekran yatay örnektir; dikeyde `--aspect 9:16`, kare/4:5 için ilgili aspect, küçük ikon ve katmanlarda gerçek ekrandaki piksel boyutlarını `--min-width` ve `--min-height` ile ver. Karışık kaynaklarda varsayılan bütünlük kontrolü ve yerleşime göre ayrı çözünürlük kontrolü yap. Vektörleri raster çözünürlüğüyle değerlendirme. Gerçekten yetersiz görüntüyü büyütüp kalite varmış gibi gösterme.
3. **Şeffaf obje çıkarma (gerektiğinde):**
   ```bash
   python tools/chroma_key.py <raw_prop.png> <assets/prop_alpha.png> --mode green
   ```

## 3. Referans Zinciri ve Render Öncesi Önizleme Kapısı
- **Stil tutarlılığı:** İlk onaylı illüstrasyonu "Asset Bible" kabul et; sonraki sahneleri bu görseli referans vererek üret.
- **Önizleme tahtası:** Ağır render öncesi görselleri hızlı önizlemede kendin kontrol et. Kullanıcıdan yalnız açıkça istediği önizleme veya çözülmemiş yaratıcı seçim için onay al:
  ```bash
  python tools/preview_frames.py --images-dir <assets_dir> <preview_dir>
  ```
- **HyperFrames kuralları:** `Date.now()` / `Math.random()` / `tl.call()` DOM mutasyonu yasak. Deterministik `paused: true` GSAP zaman çizelgesi ve sabit tohumlu (`seed`) hafif doku kullan (`engine/motion-kit/genstudio-kit.js`).

## 4. Editoryal Belgesel ve Anlatı Motion Graphics İlkeleri
- **İlkel çizim yasağı:** Gerçek görsel, illüstrasyon veya gerçek coğrafi harita verisi yerine ham dikdörtgen/şekil ya da elle uydurulmuş kaba poligon çizme.
- **Motor ve araç seçimi (cihaz bağımsız):** İşe en uygun kurulu kompozisyon motorunu, görüntü üreticisini veya NLE aracını kullan. Motor eksikse yetkilendirilmiş görevde ücretsiz ve güvenilir kurulumu değerlendir; ek ücret veya kalıcı davranış değişikliği gerekiyorsa ilgili özel kurala uy. Nitelikli görseli ham şekil çizimiyle ikame etme. Harita gereken sahnelerde gerçek coğrafi veri (`MapLibre GL JS` + yükselti verisi), katmanlı objelerde arka planı temizlenmiş şeffaf kesimler (`rembg` ile `u2net` CPU modeli) kullan. Blender, MCP, yerel GPU veya tarayıcı/WebGL seçeneklerinden gerçek iş için en uygunu seç; sırf motor türü nedeniyle eleme.
- **Bağlam ve kesim doğrulaması:** Dış kaynaklı görsellerde konuya veya döneme aykırı yabancı unsurlar varsa ham hâliyle kullanma; görseli ele veya kesimle temizleyip gözle doğrula.
- **Hız ve revizyon disiplini:** Aşırı büyük görselleri render öncesi ekrandaki hedef boyutuna ölçekle, hareket bulanıklığını yalnızca hızlı geçiş anlarında kullan, revizyonlarda tüm video yerine yalnızca değişen bölümleri yeniden render et. Motor hız ölçümleri ve teknik notlar için gerekirse `knowledge/README.md` üzerinden `AI Brain` uzmanlık arşivine bak.

## Uygulama kontrolü
Bu skill'i uygularken, her adımdan önce ve adımı yaptıktan hemen sonra kendine sor. Bir maddeye "hayır" diyorsan devam etmeden o anda düzelt.
- `brands/<marka>/BRAND.md` okundu ve görsel dil ona uyuyor mu?
- Görsel kaynağı konuya uygun mu (tarihi konuda tam çözünürlüklü arşiv `media_fetch.py --min-width 1920`; modern konuda resmi/gerçek görsel veya `image_cloud.py`)?
- Küçük görseli büyütme, boş HTML kartı, ilkel şekil/uydurma harita, marka dışı süs yok mu?
- Render öncesi `asset_gate.py` (doğru `--aspect`) ve `preview_frames.py` önizlemesinden geçirdin mi?
- Motor işe göre mi seçildi (HyperFrames/motion-kit, map-kit, Manim, Remotion, render_webgl), alışkanlıkla değil?
