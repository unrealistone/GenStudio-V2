---
name: genstudio-audio-edit
description: >-
  MCP-free local video assembly, audio cleanup, sound design, music ducking,
  loudness mastering, color matching, and editable timeline export (OTIO/FCPXML
  plus FFmpeg master render). Use for assembling cuts and graphics, mixing audio,
  color grading continuity, and final export.
---

# Kurgu, Ses Tasarımı, Renk ve Export (MCP'siz)

Premiere Pro, After Effects veya DaVinci Resolve MCP sunucularına bağımlı olmadan, tamamen ücretsiz ve deterministik yerel araçlarla profesyonel birleştirme ve ses/renk tamamlama yapılır.

## 1. Kurgu ve Düzenlenebilir Zaman Çizelgesi
- **Birleştirme:** Onaylı kesimler, şeffaf grafik katmanları, ara sahneler (cutaway) ve ses kanalları FFmpeg ile kare hassasiyetinde birleştirilir.
- **Düzenlenebilir çıktı seçeneği:** Kullanıcı sonradan DaVinci Resolve (ücretsiz sürüm dahil) veya Premiere Pro'da elle ince ayar yapmak isterse aynı kurgu planı **OpenTimelineIO (`.otio`)** veya **FCPXML (`.fcpxml`)** olarak da dışa aktarılır (proje içi göreli yollarla).
- **İki kademeli render:**
  1. *Hızlı taslak (preview):* Düşük maliyetli, hızlı kontrol kopyası → eleştirmen denetimi ve kullanıcı onayı için.
  2. *Final master:* Yalnızca onay sonrası yüksek kalite (`libx264 -crf 18`, 1080p/4K hedef çözünürlük, temiz renk uzayı, yüksek bit hızlı ses).

## 2. Profesyonel Ses Tasarımı ve Miksaj
Ses kalitesi videonun profesyonellik algısının yarısıdır:
1. **Konuşma netliği:** Gerekirse ham mikrofondaki dip gürültüyü ücretsiz yerel araçlarla (DeepFilterNet / FFmpeg hafif yüksek geçiren filtre + dengeli sıkıştırma) temizle; konuşmayı boğan yapay işlemden kaçın.
2. **Müzik seçimi ve nefes alanı:** Müzik anlatıma hizmet eder, konuşmayla yarışmaz. Konuşma başladığında FFmpeg `sidechaincompress` ile müziği yumuşak biçimde alçalt; duygusal vurgu veya geçiş anlarında kontrollü sessizlik kullan.
3. **Ses efektleri ve ortam (SFX / Foley / Ambience):** Önemli geçişlere, grafik girişlerine ve görsel vurgulara abartısız, düşük seviyeli, zamana tam oturan efektler ekle; her harekete gürültülü efekt basma.
4. **Yayın seviyesi (Loudness):** Son miksajı iki geçişli FFmpeg `loudnorm` ile yayın standardına getir (YouTube hedefi: `-14 LUFS`, True Peak `-1.5 dBTP`). Kırpılma (clipping) ve ani ses sıçramalarını ölçerek doğrula.

## 3. Renk Bütünlüğü ve Arşiv Uyumu
- Farklı kaynaklardan gelen ham görüntüler ve arşiv klipleri aynı sahne akışında sırıtıyorsa FFmpeg `lut3d` / `haldclut` veya dengeli renk düzeltme ile tutarlı ton bütünlüğü sağla.
- Altyazı gerekiyorsa YouTube kapalı altyazı (`.srt`, marka/terim düzeltmeleri uygulanmış) veya tasarıma entegre okunabilir ekran yazısı seç; okunurluk kontrastını ve güvenli kenar boşluklarını koru.
