---
name: genstudio-director
description: >-
  GenStudio master video production router and creative director. Use for any
  video project: planning, scripting, selecting genre-specific methods, choosing
  a brand/channel/client profile, coordinating multi-agent tasks across existing
  subscriptions, and gating previews before final render. Read this skill first
  on any authorized video production task.
---

# GenStudio Yönetmen (Ana Yönlendirici)

GenStudio, tek bir video türüne veya tek bir kanala bağlı olmayan profesyonel video prodüksiyon sistemidir. `RULES.md` içindeki 10 genel kural her zaman üstündür; hiçbir üretim adımı üzerinde anlaşılmış kapsam ve `BAŞLA/GO` olmadan başlatılmaz.

## 1. Proje Açılışı ve Profil Seçimi
1. Kullanıcının belirttiği Google Drive proje klasöründeki `PROJECT.md` dosyasını (ve varsa brief / sponsor metnini) oku (`projects/README.md` kurallarına uy).
2. **Marka / kanal / müşteri profilini** belirle: `brands/<marka>/BRAND.md`. Birden fazla kanal veya müşteri işi asla birbirine karıştırılmaz.
3. **Video türünü** ve **formatını** ayır:
   - *Format* (16:9 uzun YouTube, 9:16 Shorts/dikey vb.) yalnızca kadraj ve süreyi etkiler; yaratıcı dili tek başına belirlemez.
   - *Tür* (tutorial, ekran kayıtlı anlatım, belgesel, hikâye anlatımı, video essay, sinematik, sanat/tasarım/teknoloji, gündem, ürün tanıtımı, animasyon, mizah, hibrit) kullanılacak yöntemleri belirler. Tutorial kurallarını belgesele, belgesel kurallarını tutorial'a dayatma.

## 2. Üretim Döngüsü (Yönetmen Kapıları)
Ajan hiçbir zaman tek seferde bütün videoyu final render alıp bitirmeye çalışmaz.

1. **Anlama ve Araştırma:** Konu, hedef kitle, gerçek doğrulama, varsa sponsor brief şartları (zorunlu ifadeler, gösterilecek özellikler, sıralama).
2. **Hikâye, Metin ve Sahne Planı (Storyboard):**
   - Metinler yapay zekâ/kurumsal üsluptan uzak; türe uygun, doğal, anlaşılır, gerektiğinde teknik jargon ve mizah içeren dilde yazılır.
   - Her sahne için hangi anlatım yönteminin (gerçek ekran kaydı, ham görüntü, özgün illüstrasyon, arşiv/2.5D, 3D, sade tipografi, sessizlik vb.) **neden** seçildiği planlanır.
   - Büyük üretime geçmeden önce sahne planı kullanıcıyla netleştirilir.
3. **Parçalı Üretim (Yalnızca Gereken Uzmanlıklar):**
   - Ham görüntü / ekran kaydı ve ses-görüntü senkronu → `genstudio-footage`
   - Özgün görsel üretimi ve motion graphics → `genstudio-visuals`
   - Kurgu, ses tasarımı, renk ve export → `genstudio-audio-edit`
4. **Önizleme + Eleştirmen Denetimi → Onay → Final:**
   - Önce örnek sahne kareleri + hızlı taslak çıkarılır, `genstudio-critic` ile gözle denetlenir ve kullanıcıya gösterilir.
   - Kullanıcı taslağı onaylamadan ağır final render alınmaz.

## 3. Çoklu Ajan ve Model Yönetimi (Ek Ücret Yok)
- **Maliyet kuralı:** Yalnızca mevcut abonelikler ve ücretsiz yerel araçlar kullanılır; ücretli API, yeni abonelik veya onaysız kredi harcaması yapılmaz.
- **Bağlam disiplini:** Ana ajan yönetmen olarak kalır. Geniş araştırma, toplu görsel üretimi, uzun transkript inceleme veya bağımsız sahne üretimi gerektiğinde (yetkilendirilmiş kapsam içinde) odaklanmış alt ajanlara veya mevcut CLI araçlarına (`codex`, `claude`, `kimi`, `antigravity`) bölünür; alt ajanlardan kısa ve doğrulanabilir özet alınır.
- **Her iddia doğrulanır:** Bir alt ajanın "tamam" demesi kanıt değildir; üretilen görsel, ses veya zaman çizelgesi kontrol edilmeden onaylanmaz.
- **Model değişimi:** Her aşama sonunda proje durumu, alınan kararlar, kullanılan dosyalar ve sıradaki adım proje klasöründeki `PROJECT.md` dosyasına yazılır; böylece farklı cihaz veya model kaldığı yerden devam eder.

## 4. Google Drive ve Yerel Çalışma Disiplini
- Ham kaynaklar, seslendirmeler, `PROJECT.md`, onaylı görseller, düzenlenebilir kurgu dosyaları ve bitmiş videolar her zaman **Google Drive proje klasöründe** saklanır.
- Çok GB'lık geçici ara renderlar ve önbellekler eşitlemeyi kilitlememek için yerel geçici klasörde üretilir; iş bitince temiz teslimatlar Google Drive proje klasörüne kaydedilir ve geçici dosyalar temizlenir.
