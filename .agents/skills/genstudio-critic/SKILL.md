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

## 2. Gözle İnceleme ve 8 Sert Kriter
Çıkarılan kareleri gerçekten görsel olarak incele ve her başlığı 1–5 arası puanla:
1. **İlk Kare ve Kompozisyon:** İlk 1 saniyede güçlü görsel hiyerarşi var mı? Ucuz kart/slayt görünümü var mı?
2. **Çözünürlük ve Netlik:** Piksellenme, bulanıklık, bozuk kenar veya şeffaflık artığı var mı?
3. **Okunabilirlik ve Bilgi Doğruluğu:** Taşan/üst üste binen yazı, yanlış rakam/tarih veya Türkçe karakter hatası var mı?
4. **Bağlam ve Marka Uyumu:** Her görsel/efekt bu videonun konusuna ve `BRAND.md` profiline uyuyor mu?
5. **Hareket ve Ritim:** Mekanik tekrar eden aynı slayt girişleri var mı, yoksa anlatıma hizmet eden gerçek hareket mi?
6. **Hassas Senkron:** Konuşmada söylenen eylem/kavram ekrandaki görüntüyle tam oturuyor mu?
7. **Ses Sağlığı:** `report.json` içinde `audio_sample_rate == 48000`, hedef `-14 LUFS` civarı ve kırpılma (`TP > -0.5`) yok mu?
8. **İlkel Çizim, Bağlam Hatası ve Önizleme Kapısı:** Gerçek varlık yerine ilkel şekil/kaba harita çizimi, konuya veya döneme aykırı yabancı görsel unsur ya da temizlenmemiş kesim artığı varsa çıktı doğrudan **KALDI** sayılır; uzun tam render başlatılmadan önce tüm sahneleri kapsayan hızlı bir önizleme tablosu mutlaka gözle kontrol edilir.

## 3. Karar ve Dürüstlük Kuralı
- Herhangi bir kriter **3 veya altındaysa** ya da `report.json` içinde teknik uyarı (`warnings`) varsa çıktı **KALDI** sayılır; sorunlar maddelenip kökünden düzeltilir.
- Dinleyemediğin ses hissiyatını dinlemiş gibi iddia etme; teknik ölçümleri verip kulak kontrolü gerektiğini açıkça söyle.
- Aynı sahne 2 denemede düzelmiyorsa körlemesine tekrar render alma; mevcut görev kapsamında daha uygun, doğrulanmış ücretsiz yönteme geç. Yalnız çözüm kapsam dışı, maliyetli veya yaratıcı karar gerektiriyorsa kullanıcıya sor.
