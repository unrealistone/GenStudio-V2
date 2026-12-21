---
name: genstudio-audio-edit
description: >-
  Audio mixing, Pedalboard CPU vocal polish, real commercial-safe SFX
  placement, sidechain music ducking, guaranteed 48kHz / -14 LUFS loudness
  mastering, and final FFmpeg + OTIO/FCPXML delivery.
---

# Ses Tasarımı, Miksaj ve Yayın Çıkışı

Ses kalitesi, videonun profesyonellik algısının yarısıdır. Gerçekçi ortam, Foley ve fiziksel ses efektleri için kaydedilmiş ticari güvenli malzeme kullan. Özgün elektronik müzik ve beat tabanlı motion score gerektiğinde FT-Motion DSP'nin müzik enstrümanları, `operation=score` ve `feature=ft-score`, uygun bir kayıtlı adaydır. Beat'leri proje görsel zaman çizelgesiyle paylaş; score WAV'ını mevcut miks aşamasına geçir.

## 1. Gerçek ve Ticari Güvenli Ses Kaynakları (Google Drive Kütüphanesi)
- Google Drive ortak klasörünü açmak için (henüz yoksa):
  ```bash
  python tools/init_drive_library.py "<Drive>/GenStudio"
  ```
- **Gerçek SFX:** Sonniss GDC ücretsiz paketlerinden seçme temel efektler + Freesound `CC0` + Kenney `CC0`. *(BBC Sound Effects ücretsiz sitesi ticari YouTube videolarında KULLANILMAZ.)*
- **Telif güvenli müzik:** YouTube Audio Library, Uppbeat (ücretsiz katman + kredi), Incompetech (`CC-BY`).
- **Seslendirme (cihaz bağımsız):**
  - Kullanıcının kendi sesi varsa doğrudan onu kullan.
  - Aktif marka profilinde (`brands/<marka>/BRAND.md`) geçici veya özel bir ses klonu / ön işleme profili tanımlıysa önce o profili uygula. Ücret onayı veya maliyet kanıtı istenmez.
  - Hazır ses yoksa mevcut kullanıcı tercihi (ör. mevcut ElevenLabs aboneliği) ve işe uygun yerel/yerleşik/bulut TTS seçeneklerini kaliteye göre değerlendir. Bulut yöntemi:
    ```bash
    python tools/tts_natural.py --file <metin.txt> --voice Charon --out <audio/vo.wav>
    ```
    *(Anahtar `tools/env_loader.py` ile ortam değişkeninden veya Google Drive `GenStudio/.env` dosyasından otomatik okunur; bulutta anahtar yoksa Modal köprüsü: `python tools/modal_bridge.py guide`.)*
  - **Düşük seviyeli ham ses / klon ön işlemesi:** Ham ses `input_i` seviyesi çok düşükse (ör. kısık referans mikrofonlu klon), doğrudan mikse sokma; önce `input_i` LUFS ölçüp sabit ön kazançla `-18 LUFS` civarına getir, gerektiğinde gürültü temizleme (`highpass`/`lowpass`/`afftdn`/yumuşak `agate`) ve vokal EQ/kompresör uygula. Miks öncesi vokal `-15 LUFS`, müzik `-33 LUFS`, SFX `-31 LUFS` dengesini kurup `tools/audio_master.py` ile `-14 LUFS / 48 kHz` master al.
  - **Zorunlu telaffuz kontrolü:** Üretilen Türkçe sesi teslim etmeden veya videoya gömmeden önce mutlaka dinleyip/inceleyip yabancı aksan, harf yutma, dip gürültüsü veya son saniye tıklaması olmadığını doğrula (gerekirse son tıkı kırp). Robotik `edge-tts` nihai videolarda KULLANILMAZ.

## 2. Tek Komutla Yayın Standardı Miksaj (`tools/audio_master.py`)
Tüm ses miksajları `tools/audio_master.py` üzerinden yapılır:
```bash
python tools/audio_master.py \
  --voice <audio/vo.wav> \
  --music <drive/Library/Music/track.mp3> \
  --sfx-plan <audio/sfx_plan.json> \
  --polish \
  --out <audio/master_48k.wav>
```
Bu araç şunları teknik olarak garanti eder:
1. `--polish` ile Spotify `pedalboard` üzerinden temiz CPU vokal zinciri (80Hz highpass, doğal kompresyon, limiter).
2. FFmpeg `sidechaincompress` ile konuşma geldiğinde müziğin yumuşakça kısılması.
3. İki geçişli EBU R128 `loudnorm` (`-14 LUFS`, `-1.5 dBTP`).
4. `loudnorm` sonrası **zorunlu `aresample=48000` stereo** ve `ffprobe` doğrulaması (96kHz sessiz AAC hatasını kalıcı olarak engeller!).

## 3. Final Birleştirme ve Düzenlenebilir Çıktı
- Video + `master_48k.wav` birleştirirken her zaman `-c:a aac -b:a 256k -ar 48000 -ac 2` kullan.
- Kullanıcı kurgu programında elle ince ayar isterse `python tools/export_timeline.py <plan.json> <exports/timeline>` ile DaVinci Resolve Free (`.fcpxml`), `.otio` ve `.edl` çıkar.

## Uygulama kontrolü
Bu skill'i uygularken, her adımdan önce ve adımı yaptıktan hemen sonra kendine sor. Bir maddeye "hayır" diyorsan devam etmeden o anda düzelt.
- Gerçekçi ortam ve ses efekti ticari güvenli kaynaktan mı (Sonniss/Freesound CC0/Kenney)? Elektronik score varsa seçilen müzikal hit'ler gerçek görsel event'lerle uyumlu mu?
- Ham ses çok kısıksa önce LUFS ölçüp ön kazanç/temizlik yaptın mı?
- Miksi `audio_master.py --polish` ile mi yapıyorsun (sidechain ducking, -14 LUFS / -1.5 dBTP, 48 kHz stereo)?
- Birleştirmede `-c:a aac -b:a 256k -ar 48000 -ac 2` kullanıyor musun?
- Türkçe telaffuzu, harf yutmayı, dip gürültüsünü ve sondaki tıkı gerçekten kontrol ettin mi; edge-tts gibi robotik ses yok mu?
