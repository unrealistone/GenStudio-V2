---
name: genstudio-footage
description: >-
  Analyze raw footage and screen recordings deeply, extract word-level speech
  timestamps, detect UI/scene changes, build frame-accurate rough cuts, and
  synchronize voiceovers (such as ElevenLabs recordings) tightly with on-screen
  actions. Use for tutorials, talking-head cuts, documentary raw footage
  logging, or any media-sync step.
---

# Görüntü, Ekran Kaydı Analizi ve Hassas Senkron

Rastgele birkaç kareye bakarak bir ekran kaydını veya ham görüntüyü anladığını varsaymak yasaktır.

## 1. Ortam Kontrolü
Yerel araçları görmek için önce `python tools/check_env.py` çalıştır. Ücretsiz yerel yığın: `ffmpeg`, `ffprobe`, yerel Whisper (`faster-whisper` / `whisperx` / Apple Silicon'da `mlx-whisper`), `scenedetect` (PySceneDetect), isteğe bağlı `auto-editor`.

## 2. Ekran Kaydı Tutorial Akışı (Özel Yöntem)
Kullanıcı önce ekran kaydını alıp verdiğinde:
1. **Derin görsel inceleme:**
   - `scenedetect` veya FFmpeg sahne değişimi filtresiyle (`select='gt(scene,0.08)'` / periyodik + değişim bazlı kareler) zaman damgalı kare şeritleri (contact sheet) ve kritik an kareleri çıkar.
   - Çıkarılan kareleri gözle incele: hangi menüye girildi, nereye tıklandı, ne yazıldı, hangi sonuç çıktı, nerede bekleme/yükleme oldu — kronolojik **Eylem Günlüğü (Action Log)** çıkar (`mm:ss.ms → ekrandaki işlem`).
2. **Araştırma ve seslendirme metni:**
   - Gerekirse konu hakkında doğrulama araştırması yap.
   - Eylem günlüğüne birebir dayanan, doğal, samimi, ekrandaki adımlarla uyumlu seslendirme metnini hazırla ve kullanıcıya ver (kullanıcı ElevenLabs'ta seslendirir).
3. **Kelime düzeyinde hassas senkron:**
   - Kullanıcı seslendirme dosyasını verdiğinde yerel `whisperx` veya `faster-whisper` (`word_timestamps=True`) ile **kelime kelime zaman damgaları** çıkar.
   - Seslendirmedeki her eylem cümlesini ("şu butona tıklıyoruz", "buraya bunu yazıyoruz", "sonuç ekranda") Eylem Günlüğündeki gerçek zaman noktasına bağla.
   - **Zamanlama uyumu:** Görüntü seslendirmeden uzunsa gereksiz bekleme/yükleme kısımlarını kes veya akıcı hızlandır (`setpts`); görüntü seslendirmeden kısaysa kritik kareyi dondur/yavaşlat (`tpad` / `setpts`). Önemli tek bir tıklama veya yazım adımını asla atlama.

## 3. Ham Konuşma / Belgesel / Röportaj Kaba Kurgusu
1. Yerel Whisper ile zaman damgalı döküm çıkar.
2. **İki aşamalı kesim:**
   - *Anlamsal kesimler (dil sürçmesi, tekrar alınan cümle, gereksiz sapma):* Önce zaman damgalı tablo hâlinde kullanıcıya göster ve onayla; onaysız içerik silme.
   - *Mekanik sessizlik/ritim kesimi:* Ham koordinatlarda önce anlamsal kesimleri FFmpeg `select`/`aselect` ile yap, ardından gerekiyorsa `auto-editor` veya FFmpeg ile boşlukları türe uygun ritimde ayarla (belgeselde nefes payı bırak, hızlı anlatımda sıkılaştır).
3. Kesim sonrası yeni zaman çizelgesini yeniden eşleştir ki grafikler ve ses efektleri kaymasın.

## 4. Çıktı Disiplini
- Kesim listesi ve eylem günlüğü proje klasörüne kaydedilir (tekrar analiz yapıp limit yakmamak için).
- Geçici dev video dosyaları yerel scratch klasöründe işlenir, temiz çıktı Google Drive proje klasörüne aktarılır.
