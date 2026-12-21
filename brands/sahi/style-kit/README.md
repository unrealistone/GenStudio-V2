# Sahi Visual Style Kit (v1)

Bu klasör, kullanıcının 15 görsellik moodboard'undan çıkarılıp görsel olarak onaylanan **Sahi editoryal görsel dilinin v1 temelini** barındırır.

## v1 Kapsamı (Kurulu)
- **`sahi-base.css`:** Sıfır sabit hex içeren, tamamen `tools/color_palette.py` (`palette.css`) ile beslenen ortak Sahi temel stilleri (45° kesik etiket, baklava nokta, yırtık kağıt maskeleri, film greni/kağıt dokusu, logo polarite sınıfları).
- **`templates/` — 5 Editoryal Sahne Arketipi:**
  1. `01_slit_portrait.html` — Odak Yarığı (`hook`)
  2. `02_torn_collage.html` — Yırtık Belge Kolajı (`tension`)
  3. `03_monochrome_data.html` — Monokrom + Seçici Vurgu & Veri (`data`)
  4. `04_cinematic_act.html` — Sinematik Atmosfer & Bölüm Geçişi (`context`)
  5. `05_sahi_outro.html` — Sahi Kapanış & 45° Modüler İmza (`outro`)

## v2+ Geliştirme Durumu
- **Tipografi & Fontlar:** Tamamlandı (`genstudio-typography`, 8/8 tam Türkçe yerel foundry fontu `brands/sahi/fonts/`).
- **Canvas 2D & Hareket:** v1 kuruldu (`sahi-canvas`, `brands/sahi/canvas-kit/sahi-canvas-kit.js`).
- **Sıradaki geliştirme:** WebGL2 shader dokuları, gerçek `rembg` özne kesimli 2.5D tipografi sarması ve ses ritmine kilitli geçişler.
