# Reference Video Production Workflow (Referans Videodan Benzerini Üretme)

Kaynak ilhamı: `OpenMontageInc/OpenMontage` ("Start From A Video You Already Love") ve `aimvgg/claude-video-editing-skills`.
GenStudio kurallarına göre yerel öncelikli ve ek ücret çıkarmadan çalışır.

## Akış

1. **Referansı İncele (`yt-dlp` + `footage_sync.py` + `preview_frames.py`)**
   - Kullanıcının verdiği YouTube / Short / Reel / TikTok veya yerel klibi analiz et (telifli içeriği videoda kullanma; yalnızca yapı/ritim analizi için incele).
   - Şunları çıkar:
     - İlk 3 saniye kanca (hook) mekaniği
     - Sahne uzunlukları ve kesim ritmi (ortalama çekim süresi, beat değişimleri)
     - Anlatım yapısı (sorun → dönüm noktası → örnek → kapanış)
     - Tipografi, kadraj ve ses/müzik yoğunluğu

2. **Slot Haritası (Slot Sheet) Oluştur**
   - Her sahne için: `[başlangıç-bitiş]`, `süre`, `görsel tip` (B-roll / tipografi / ekran / diyagram / harita), `geçiş vektörü` (`motion-doctrine.md` uyumlu), `ses/müzik aksiyonu`.

3. **2–3 Özgün Konsept Önerisi Sun (Üretime Geçmeden Önce)**
   - **Neyi koruyoruz:** Ritim, kanca yapısı, sahne yoğunluğu, ton.
   - **Neyi değiştiriyoruz:** Konu, görsel dil, marka profili (`BRAND.md`), özgün anlatım.
   - **Araç yolu ve maliyet:** GenStudio'daki ücretsiz/yerel araçlarla (`HyperFrames`, `Remotion`, `FFmpeg`, `faster-whisper`, açık arşivler) tam üretim planı; ek ücretli API gerekip gerekmediğini açıkça bildir.

4. **Önce Kısa Örnek Sahne / Önizleme, Sonra Tam Render**
   - Tüm videoyu körlemesine render almadan önce ilk 5–8 saniyelik kanca sahnesini veya `preview_frames.py` temas tablosunu doğrula.
   - Teslim öncesi `critic_pack.py` + `playbooks/design-craft/composition-design-review.md` kontrolünden geçir.
