---
name: genstudio-critic
description: >-
  Strict programmatic + visual quality control gate for GenStudio. Runs
  asset_gate.py, preview_frames.py, and critic_pack.py before presenting any
  draft or final video. Enforces brutal honesty and stops 50-revision loops.
---

# Gerçek Kalite Kontrol (Sert Eleştirmen Kapısı)

Bir videonun render almış olması veya 1080p çıkması **kalite kanıtı değildir.** Ajan kendi yaptığı zayıf işi asla "harika oldu" diye övemez.

## 1. İki Kademeli Otomatik Kapı
1. **Render Öncesi Kapı (Zaman/Limit Kurtarıcı):**
   - `python tools/asset_gate.py <assets_dir>` (bütünlük); hedef tam ekran ise `--aspect 16:9` / `--aspect 9:16`, küçük katmanlarda gerçek yerleşim boyutları ile ayrı kontrol
   - `python tools/preview_frames.py --images-dir <assets_dir> <preview_dir>` (varlık tahtasını gözle kontrol et)
2. **Render Sonrası Doğrulama Paketi:**
   ```bash
   python tools/critic_pack.py <taslak.mp4> <critic_dir>
   ```
   Bu araç `contact_sheet.png`, tam çözünürlüklü kritik an kareleri (`keyframe_*.png`) ve `report.json` (çözünürlük, `audio_sample_rate`, EBU R128 LUFS/True Peak, uyarılar) üretir.

## 2. Gözle İnceleme, Tasarım Rubriği ve 8 Sert Kriter
Tasarım odaklı kompozisyonlarda (marka, ürün, lansman, showreel, motion graphics) `playbooks/design-craft/composition-design-review.md` içindeki **`blocker / fix / polish`** rubriğini uygula: tüm kareleri tek seferde inceleyip bütün `blocker` bulgularını tek düzeltme turunda gider; 3 kez üst üste aynı sahne şablonunu tekrarlama ve gereksiz tamamı BÜYÜK HARF zorlaması yapma.

Çıkarılan kareleri gerçekten görsel olarak incele ve her başlığı 1–5 arası puanla:
1. **İlk Kare ve Kompozisyon:** İlk 1 saniyede güçlü görsel hiyerarşi ve tek ana odak var mı? Ucuz kart/slayt görünümü veya birbiriyle yarışan metin yığını var mı?
2. **Çözünürlük ve Netlik:** Piksellenme, bulanıklık, bozuk kenar veya şeffaflık artığı var mı?
3. **Okunabilirlik ve Bilgi Doğruluğu:** Taşan/üst üste binen yazı, bozuk harf aralığı, yanlış rakam/tarih veya Türkçe karakter hatası var mı?
4. **Bağlam ve Marka Uyumu:** Her görsel/efekt bu videonun konusuna ve `BRAND.md` profiline uyuyor mu? Başka bir videonun şablonu kopyalanmış mı?
5. **Hareket, Geçiş ve Ritim:** Mekanik tekrar eden aynı slayt girişleri veya kopuk kesmeler mi var, yoksa anlatıma hizmet eden ağırlıklı hareket, yön sürekliliği ve bilinçli kadraj çeşitliliği mi?
6. **Hassas Senkron ve Anlatım–Görsel Eşleşmesi:** Konuşmada söylenen her cümle/kavram (zaman, mekân, ışık, nesne) ekrandaki görüntüyle birebir örtüşüyor mu? Kliplerin baş/son kısımlarında anlatımla çelişen kareler kalmış mı?
7. **Ses Sağlığı:** `report.json` içinde `audio_sample_rate == 48000`, hedef `-14 LUFS` civarı ve kırpılma (`TP > -0.5`) yok mu?
8. **İlkel Çizim, AI Slayt Şablonu ve Önizleme Kapısı:** Gerçek varlık yerine ilkel şekil/kaba harita çizimi, tekrar eden AI slayt kalıbı, konuya/cümleye aykırı yabancı görsel unsur ya da temizlenmemiş kesim artığı varsa çıktı doğrudan **KALDI** sayılır; uzun tam render başlatılmadan önce tüm sahneleri kapsayan hızlı bir önizleme tablosu mutlaka gözle kontrol edilir.

Motion reel için `operation=review`, `feature=motion-analysis` kayıtlı analizini seçebilirsin. engine/motion-review/README.md içindeki Mort1d ve Motionsmith native ölçümleri görsel hit/beat, ses onset ve frekans dengesini gösterir. Seamless loop isteniyorsa loop-analysis özelliğini kullan. Gerçek görsel hit zamanlarını event_times olarak ver ve native kare tablolarına bak.

## 3. Karar ve Dürüstlük Kuralı
- Herhangi bir kriter **3 veya altındaysa** ya da `report.json` içinde teknik uyarı (`warnings`) varsa çıktı **KALDI** sayılır; sorunlar maddelenip kökünden düzeltilir.
- Dinleyemediğin ses hissiyatını dinlemiş gibi iddia etme; teknik ölçümleri verip kulak kontrolü gerektiğini açıkça söyle.
- Aynı sahne 2 denemede düzelmiyorsa körlemesine tekrar render alma; mevcut görev kapsamında daha uygun, doğrulanmış ücretsiz yönteme geç. Yalnız çözüm kapsam dışı, maliyetli veya yaratıcı karar gerektiriyorsa kullanıcıya sor.

## Uygulama kontrolü
Bu skill'i uygularken, her adımdan önce ve adımı yaptıktan hemen sonra kendine sor. Bir maddeye "hayır" diyorsan devam etmeden o anda düzelt.
- Render öncesi `asset_gate.py` (doğru `--aspect`) ve `preview_frames.py` önizlemesini çalıştırıp gözle baktın mı?
- Render sonrası `critic_pack.py` ile kareleri ve `report.json`'u ürettin mi; uyarı varsa işi geçmiş saymıyor musun?
- 8 kriterden (ilk kare, netlik, okunabilirlik, marka, ritim, anlatım-görsel eşleşmesi, ses, slayt şablonu) 3 ve altı olan var mı? Varsa kökünden düzelt.
- Dinlemediğin sesi dinlemiş gibi, görmediğin kareyi görmüş gibi yazmıyor musun?
- Aynı sahne iki denemede düzelmediyse körlemesine tekrar render yerine başka yönteme geçtin mi?
