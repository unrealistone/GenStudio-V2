---
name: genstudio-footage
description: >-
  Analyze raw footage and screen recordings, extract CPU word-level timestamps,
  run silence/rough cuts with auto-editor, align voiceovers (ElevenLabs) to exact
  screen clicks, and export editable timelines (OTIO/FCPXML or a suitable NLE integration).
---

# Görüntü, Ekran Kaydı Analizi ve Hassas Senkron

Rastgele birkaç kareye bakarak bir ekran kaydını veya ham görüntüyü anladığını varsaymak yasaktır. `tools/footage_sync.py` ve `tools/export_timeline.py` mevcut yöntemlerdir; doğrulanmış daha uygun araç, NLE/MCP veya kurulu skill kullanılabilir. Çıktı ve senkron gerçek zaman damgalarıyla doğrulanır.

## 1. Ekran Kaydı Tutorial Akışı
1. **Ortam kontrolü:** `python tools/check_env.py`
2. **Sahne/eylem çıkarımı:**
   ```bash
   python tools/footage_sync.py analyze <raw/screen.mp4> <preview/analysis>
   ```
   Oluşan `action_log.json` ve sahne karelerini gözle incele; menü, tıklama, yazım ve bekleme anlarını kronolojik olarak doldur.
3. **Seslendirme metni ve kelime zaman damgaları:**
   - Metin Eylem Günlüğüne birebir dayanır; kullanıcı ElevenLabs veya kendi sesiyle kaydettiğinde:
   ```bash
   python tools/footage_sync.py transcribe <audio/vo.wav> <audio/transcript> --language tr
   ```
   Bu komut CPU üzerinde `faster-whisper` ile `words.json`, `captions.srt` ve `transcript.txt` üretir.
4. **Kare hassasiyetinde senkron (`sync-exec`):**
   - `words.json` içindeki eylem kelimelerini ekrandaki gerçek tıklama/yazım anlarına eşleyen `sync_plan.json` hazırla (bekleme anlarında hızlandırma `speed: 2.0-3.0`, anlatımın uzadığı anlarda son kare dondurma `freeze_end`).
   - Önemli hiçbir tıklamayı veya yazım adımını kesme!
   ```bash
   python tools/footage_sync.py sync-exec <scenes/sync_plan.json> <exports/synced_screen.mp4>
   ```

## 2. Konuşma / Röportaj / Belgesel Kaba Kurgusu (`video-use` Kurgu Kuralları)
Detaylı 12 kurgu doğruluk kuralı için: `playbooks/b-roll-talking-head/video-use-editing-craft.md`.
1. `python tools/footage_sync.py transcribe <raw/cam.mp4> <audio/transcript> --language tr`
2. **Token-dostu ham görüntü okuma (`takes_packed.md`):**
   ```bash
   python tools/pack_transcripts.py <audio/transcript/words.json> -o <audio/transcript/takes_packed.md>
   ```
   Ham JSON yerine 0.5sn sessizlik veya konuşmacı değişiminde bölünmüş kelime-hassas `takes_packed.md` üzerinden kesim kararları (EDL) çıkarılır.
3. **Anlamsal kesimler (tekrar/hata) ve kesim kalitesi:** Yetkilendirilmiş kurgu kapsamı içinde açık tekrar/hataları düzelt ve kararları zaman damgasıyla kaydet. Konuşmanın anlamını değiştiren veya kapsamı belirsiz cümle silme kararını kullanıcıyla netleştir. Kullanıcı onaylı metni aynen koruma talebinde bulunduysa bu şart geçerlidir.
   - **Kelime ortasından kesme:** Kesimleri kelime sınırına hizala ve 30–200ms tampon bırak.
   - **30ms ses crossfade:** Segment sınırlarında ses patlamasını önlemek için `afade=t=in:st=0:d=0.03,afade=t=out:st={dur-0.03}:d=0.03` uygula.
   - **Altyazı daima en sonda:** Altyazı katmanını tüm görsel/overlay işlemlerinden sonra ekle.
4. **Kesim sınırı ve siyah kare doğrulaması:**
   ```bash
   python tools/cut_boundary_check.py <exports/draft.mp4> <preview/cuts> --cuts 4.2,11.8,23.5
   ```
   Kesim noktalarının ±1sn çevresinden kare çıkarır, siyah kare (`blackdetect`) ve EBU R128 ses sağlığını denetler.
5. **Mekanik sessizlik kesimi (`auto-editor`) ve NLE çıktısı:**
   - Hızlı anlatım/Shorts: `--margin 0.12s`
   - Eğitim/konuşma: `--margin 0.18s`
   - Belgesel/hikâye: agresif sessizlik kesimi YAPMA (nefes payı koru).
   ```bash
   python tools/footage_sync.py rough-cut <raw/cam.mp4> <exports/rough_cut.fcpxml> --export resolve --margin 0.18s
   ```
4. **Düzenlenebilir zaman çizelgesi (uygun NLE/MCP veya dosya aktarımı):**
   ```bash
   python tools/export_timeline.py <scenes/sync_plan.json> <exports/timeline>
   ```
   Aynı anda `.otio`, DaVinci Resolve Free uyumlu `.fcpxml` ve `.edl` üretir.

## Uygulama kontrolü
Bu skill'i uygularken, her adımdan önce ve adımı yaptıktan hemen sonra kendine sor. Bir maddeye "hayır" diyorsan devam etmeden o anda düzelt.
- Görüntüyü birkaç kareye bakıp değil, `footage_sync.py analyze`/`transcribe` çıktısıyla mı anlıyorsun?
- Kesimler kelime sınırında, 30–200 ms tamponla ve 30 ms ses crossfade ile mi?
- Önemli tıklama/yazım adımı kesilmedi mi; sessizlik kesimi türe uygun mu (Shorts 0.12s, eğitim 0.18s, belgeselde agresif kesim yok)?
- Kesim noktalarını `cut_boundary_check.py` ile siyah kare ve ses için kontrol ettin mi?
- Altyazı en sonda mı ekleniyor?
