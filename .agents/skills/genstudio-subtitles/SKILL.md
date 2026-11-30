---
name: genstudio-subtitles
description: >-
  Generate broadcast SRT/ASS subtitles and 9:16 Shorts/Reels kinetic word-level
  captions using engine/subtitle-kit/make_ass.py and faster-whisper words.json,
  respecting Turkish UTF-8 characters and vertical UI safe zones.
---

# Altyazı ve Kinetik Kelime Başlıkları

1. Önce ses dosyasından kelime zaman damgalarını çıkar:
   ```bash
   python tools/footage_sync.py transcribe <audio/vo.wav> <audio/transcript> --language tr
   ```
2. **Marka/terim düzeltmesi:** `words.json` ve `captions.srt` içindeki özel isimleri, teknik terimleri ve Türkçe yazım hatalarını render öncesi düzelt.
3. **Kinetik `.ass` altyazı üret (`engine/subtitle-kit/make_ass.py`):**
   - Dikey Shorts / Reels / TikTok (`9:16` — alt %22 UI alanından otomatik kaçınır):
     ```bash
     python engine/subtitle-kit/make_ass.py <audio/transcript/words.json> <exports/kinetic.ass> --aspect 9:16 --primary-hex "#F6F3EC" --highlight-hex "#F2B705"
     ```
   - Yatay YouTube (`16:9` temiz yayın altyazısı):
     ```bash
     python engine/subtitle-kit/make_ass.py <audio/transcript/words.json> <exports/sub_16x9.ass> --aspect 16:9
     ```
4. İleri seviye özel CSS animasyonlu Reels altyazısı gerekiyorsa isteğe bağlı `pycaps` (`python tools/setup_env.py --with-optional pycaps`) ve `playbooks/short-form-vertical/caption-animation.md` kılavuzu kullanılabilir.
