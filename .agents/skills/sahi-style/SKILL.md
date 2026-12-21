---
name: sahi-style
description: Sahi ana markasının görsel dili ve zevk pusulası. Sabit şablon kopyalamak yerine `brands/sahi/references/` içindeki tam çözünürlüklü referans görsellere bizzat bakarak konuya özgü, hareketli ve temiz editoryal sahneler üretir.
---

# Sahi Görsel Stil Sistemi

> **Şablon kopyalamak YOK.** `brands/sahi/style-kit/templates/` ve bitmiş HTML örnekleri kaldırıldı; her videonun yerleşimi konusuna göre sıfırdan, özgün ve hareketli kurulur.

## Gerçekten Çalışan Üretim Sırası

1. **Önce gözünle bak (metin özetinden tahmin etme):**
   - `brands/sahi/references/` içindeki tam çözünürlüklü referans görselleri (`ref_01`–`ref_37`) **bizzat açıp incele**.
   - Bunları birebir kopyalama; **ritim, negatif alan (%30–40 boşluk), ışık-gölge, harf ölçeği ve katman derinliği** referansı olarak al.
2. **Renk ve Türkçe fontu konuya göre üret:**
   - `color_palette.py` (genstudio-color; `--extract-from` / `--domain` / `--mood`) → `color_script.json` + `palette.css` (elle hex yazma).
   - `type_system.py` (genstudio-typography; `--domain` / `--mood` / `--aesthetic geometric|editorial|monumental|brutalist|archival`) → `type_script.json` + `typography.css` (12/12 Türkçe doğrulamalı yerel foundry fontlar; Google Fonts yok).
3. **Konuya özel 2–3 yön çıkar, sonra sıfırdan üret (kopyalamadan):**
   - Referans görsellere baktıktan sonra **kod yazmadan önce** o konuya özgü birbirinden farklı 2–3 kısa görsel yön yaz (ritim, boşluk, ışık-gölge, font karakteri, kamera/kurgu) ve en uygununu seç.
   - Bitmiş bir HTML örneği arama/kopyalama. 7 ayrı kopuk `01.html…07.html` slaytı yerine **tek kesintisiz Canvas/GiveMotion zaman çizgisi** veya gerçek hareketli `<video>` (`object-fit: cover`, tam ekran 9:16) kurgusu kur.
4. **Görsel araç kutusu (`brands/sahi/`):**
   - `style-kit/sahi-base.css` (ortak değişkenler, `.sahi-mask-line`, `.sahi-logo-on-dark`)
   - `canvas-kit/sahi-canvas-kit.js` (seek-safe Canvas 2D hareket araçları)
   - Resmi logo: `sahi-logo-v2.svg` (koyu zeminde `.sahi-logo-on-dark`, açık zeminde `.sahi-logo-on-light`)
   - Altyazı: `make_ass.py` (genstudio-subtitles) (`color_script.json` ve `type_script.json` dosyalarını otomatik okur)
5. **Render sonrası karelere gözünle bak ve şu yasakları kontrol et:**
   - Bulanık alt/üst bar (`boxblur`) veya siyah letterbox şeridi
   - Aynı slayt iskeletinin (fotoğraf + dev sayı + küçük üst etiket) tekrarı
   - Sinema/hikâye videosunda gereksiz finans/çubuk grafik (bar chart)
   - Kesik Türkçe aksan (`İ, Ğ, Ö, Ü, Ş, Ç`) veya varsayılan çirkin sarı altyazı
   - Boş yuvarlak AI kartları, neon glow, mor-mavi gradyanlar

## Uygulama kontrolü
Bu skill'i uygularken kendine sor. Bir maddeye "hayır" diyorsan devam etmeden düzelt.
- `brands/sahi/references/` görsellerini kod yazmadan önce açıp baktın mı?
- Her anda tek odak ve %30–40 boşluk var mı?
- Aynı iskelet (fotoğraf + dev sayı + küçük etiket) tekrar ediyor mu?
- Yazı sözle aynı anda mı geliyor; hiçbir kare 3 saniyeden uzun durağan mı kalmıyor?
