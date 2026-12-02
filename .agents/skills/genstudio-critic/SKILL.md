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
   - `python tools/asset_gate.py <assets_dir> --min-width 1920` (pikselli/bozuk dosyayı baştan reddeder)
   - `python tools/preview_frames.py --images-dir <assets_dir> <preview_dir>` (varlık tahtasını gözle kontrol et)
2. **Render Sonrası Doğrulama Paketi:**
   ```bash
   python tools/critic_pack.py <taslak.mp4> <critic_dir>
   ```
   Bu araç `contact_sheet.png`, tam çözünürlüklü kritik an kareleri (`keyframe_*.png`) ve `report.json` (çözünürlük, `audio_sample_rate`, EBU R128 LUFS/True Peak, uyarılar) üretir.

## 2. Gözle İnceleme ve 7 Sert Kriter
Çıkarılan kareleri gerçekten görsel olarak incele ve her başlığı 1–5 arası puanla:
1. **İlk Kare ve Kompozisyon:** İlk 1 saniyede güçlü görsel hiyerarşi var mı? Ucuz kart/slayt görünümü var mı?
2. **Çözünürlük ve Netlik:** Piksellenme, bulanıklık, bozuk kenar veya şeffaflık artığı var mı?
3. **Okunabilirlik ve Bilgi Doğruluğu:** Taşan/üst üste binen yazı, yanlış rakam/tarih veya Türkçe karakter hatası var mı?
4. **Bağlam ve Marka Uyumu:** Her görsel/efekt bu videonun konusuna ve `BRAND.md` profiline uyuyor mu?
5. **Hareket ve Ritim:** Mekanik tekrar eden aynı slayt girişleri var mı, yoksa anlatıma hizmet eden gerçek hareket mi?
6. **Hassas Senkron:** Konuşmada söylenen eylem/kavram ekrandaki görüntüyle tam oturuyor mu?
7. **Ses Sağlığı:** `report.json` içinde `audio_sample_rate == 48000`, hedef `-14 LUFS` civarı ve kırpılma (`TP > -0.5`) yok mu?
8. **Ham Şekil, Anakronizm ve Önizleme Kapısı:** İlkel `fillRect`/el poligonu çizimi, tarihi sahnede modern nesne (bina/araba/bayrak/vitrin) veya temizlenmemiş `rembg` kenar artığı varsa doğrudan **KALDI** sayılır; tam render öncesi tüm sahneleri kapsayan tek bir hızlı `--noblur` iletişim tablosu (`contact_sheet`) gözle kontrol edilmeden ağır render başlatılmaz.

## 3. Karar ve Dürüstlük Kuralı
- Herhangi bir kriter **3 veya altındaysa** ya da `report.json` içinde teknik uyarı (`warnings`) varsa çıktı **KALDI** sayılır; sorunlar maddelenip kökünden düzeltilir.
- Dinleyemediğin ses hissiyatını dinlemiş gibi iddia etme; teknik ölçümleri verip kulak kontrolü gerektiğini açıkça söyle.
- Aynı sahne 2 denemede düzelmiyorsa körlemesine tekrar render alma — sorunu ve alternatif çözümü netçe kullanıcıya sun.
