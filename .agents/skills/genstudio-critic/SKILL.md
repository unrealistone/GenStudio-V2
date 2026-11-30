---
name: genstudio-critic
description: >-
  Strict visual, editorial, audio, and sync quality control gate for GenStudio.
  Use before presenting any draft or final video, motion graphic, or generated
  visual asset. Prevents declaring amateur/template output or untested renders
  as professional.
---

# Gerçek Kalite Kontrol (Sert Eleştirmen Kapısı)

Bir videonun render almış olması, 1080p/60fps çıkması veya dosya boyutunun sıfırdan büyük olması **kalite kanıtı değildir.** Ajan kendi yaptığı zayıf işi asla "harika oldu" diye sunamaz.

## 1. Zorunlu Doğrulama Verisi Çıkar
Her taslak veya sahne sonrası FFmpeg ile şu somut kanıtları üret:
1. **Zaman damgalı kare şeridi (contact sheet):** Videonun tamamını düzenli aralıklarla gösteren ızgara görsel.
2. **Kritik an kareleri (tam çözünürlük):** İlk kare (0–2. sn kanca), önemli grafik/yazı girişleri, ekran kaydı tıklama anları, geçiş anları.
3. **Ses ve senkron ölçümleri:** FFmpeg `ebur128` / `loudnorm` ölçümü (entegre LUFS, true peak), istenmeyen uzun sessizlik veya ses kırpılması kontrolü, kelime zaman damgası ile ekrandaki eylem zamanı farkı.

## 2. Gözle İnceleme ve 7 Sert Kriter
Çıkarılan kareleri gerçekten görsel olarak oku ve mümkünse ayrı/eleştirel bir bakışla (gerekirse ayrı alt ajanla) her başlığı 1–5 arası puanla:

1. **İlk Kare ve Kompozisyon:** Ekran boş/dengesiz mi? Ucuz kart/slayt görüntüsü var mı? Görsel hiyerarşi ilk saniyede net mi?
2. **Okunabilirlik ve Bilgi Doğruluğu:** Yazılar taşmış mı, üst üste binmiş mi, kontrast yeterli mi? Ekrandaki sayılar, isimler, teknik bilgiler ve yazım hatasız mı?
3. **Görsel Anlatım ve Özgünlük:** Görsel gerçekten anlatılan fikri güçlendiriyor mu, yoksa sadece süs/dolgu mu? Marka profilindeki (`BRAND.md`) yasaklardan biri ihlal edilmiş mi?
4. **Ritim ve Tekrar Kontrolü:** Aynı geçiş veya aynı düzen mekanik biçimde tekrar ediyor mu? Tempo video türüne uygun mu?
5. **Hassas Senkron:** Seslendirmede söylenen işlemle ekranda görünen hareket/yazı/sonuç tam çakışıyor mu?
6. **Ses Dengesi:** Konuşma her yerde net mi? Müzik veya efekt konuşmayı bastırıyor mu? Seviye yayın standardında mı?
7. **Brief ve Geçmiş Hata Kontrolü:** Kullanıcının istekleri, varsa sponsor brief şartları ve önceki geri bildirimler eksiksiz karşılandı mı?

## 3. Karar ve Dürüstlük Kuralı
- Herhangi bir kriter **3 veya altındaysa** (ya da tek bir kritik senkron/okunabilirlik/marka ihlali varsa) çıktı **KALDI** sayılır; sorunlu sahneler net maddelerle listelenip düzeltilir.
- İzlenemeyen hareket akışı veya dinlenemeyen ses detayı varsa bu açıkça belirtilir: *"Görsel kareleri ve ses seviyelerini doğruladım, ancak sesin müzikal hissini kulakla dinleyemedim — taslakta bu kısmı sizin kulağınızla kontrol etmeniz gerekir."*
- Kullanıcıya yalnızca gerçekten eleştirmen kapısından geçmiş temiz taslak veya dürüst sorun raporu sunulur.
