---
name: genstudio-director
description: >-
  GenStudio master video production router and creative director. Use FIRST on
  any authorized video project to run tools/route_project.py, pick the exact
  engines, MIT/Apache playbooks, CLI tools, brand profile, and quality gates
  for the current video genre without tunnel-visioning on one style or tool.
---

# GenStudio Yönetmen (Akıllı Yönlendirici)

GenStudio, tek bir motora, tek bir video türüne, tek bir bilgisayara veya tek bir modele bağlı değildir. `RULES.md` içindeki 10 kural her zaman üstündür; hiçbir araç veya üretim adımı üzerinde anlaşılmış kapsam ve `GO/-go` olmadan başlatılmaz.

## 1. Proje Açılışı ve Otomatik Yönlendirme (İlk Adım)
0. İş için henüz uygun yetenek keşfi yapılmadıysa GenStudio kökünde `node tools/capabilities.cjs --query "görevin konusu"` çalıştır; mevcut yerel araçları, kişisel/ortak skill'leri ve yeni kurulan repoları değerlendir. Envanter bulunmuş olmayı gösterir, çalıştığını değil. İlgili talimatları oku, gerekli aracı küçük gerçek denemeyle doğrula ve üretimde kullan. Yeni kurulumda `--path` ile tekrar keşfet; uygun araç varken sebepsiz kendi altyapını yazma. Kullanılamıyorsa somut engeli belirt; teslimde gerçek araç çağrısını ve çıktıyı kontrol et.
1. Kullanıcının belirttiği Google Drive proje klasöründeki `PROJECT.md` dosyasını (ve varsa brief/sponsor metnini) oku (`projects/README.md`).
2. **Marka / kanal / müşteri profilini** aç: `brands/<marka>/BRAND.md`. Farklı kanalların veya müşterilerin stilleri asla karıştırılmaz.
3. **Akıllı Yönlendiriciyi çalıştır:**
   ```bash
   python tools/route_project.py --genre <tur> --brand <marka> --aspect <16:9|9:16>
   ```
   Güncel türler: `python tools/route_project.py --list`. Motion design showreel, ürün showreel’i ve kinetik marka filmi için `motion-showreel` rotasını seç. Bu rota konu ve kategori girdisiyle başlayabilir. Örnek ve teknik tarif isteğe bağlıdır.
4. Uzmanlık bilgisi gerekiyorsa `knowledge/README.md` uyarınca AI Brain'de yalnız ilgili konuyu araştır. Wiki karar desteğidir, kural değildir; mevcut marka profili, onaylı kişisel tercihler, skill ve araç yöntemi korunur. Erişim yoksa yapılabilen işi sürdür, zorunlu eksik bilgiyi bildir.
5. Yönlendiricinin önerdiği ve gerçekten ilgili **`playbooks/*.md`** uzmanlık kılavuzlarını oku (yalnızca bu videoya gerekenleri oku — bağlamı şişirme!). Tüm ekosistem ve lisans/risk matrisi için `ECOSYSTEM.md` dosyasına bak.

## 2. Zorunlu Üretim Kapıları (50 Revizyon Döngüsünü Önleme)
Aşağıdaki kalite kontrolleri işin ölçeğine göre uygulanır. Onaylı görev içindeki teknik plan, test, önizleme, düzeltme ve final render için tekrar kullanıcı onayı istenmez. Kullanıcının özellikle seçim yapması gereken yaratıcı kararlar, kapsam değişiklikleri ve özel onaylar ayrı tutulur.
1. **Plan & Sahne Akışı:** Metin + sahne bazlı teknik seçimi (ekran kaydı, yüksek çözünürlüklü arşiv, özgün illüstrasyon, 2D motion, harita, Manim vb.) kullanıcıyla netleştir.
2. **Kaynak Toplama + Sert Kapı (`asset_gate.py`):**
   - Açık arşivler -> `python tools/media_fetch.py ... --min-width 1920`
   - Tüm görsel/ses/video kaynakları -> `python tools/asset_gate.py <assets_dir>` (karışık kaynaklarda önce bütünlük; çözünürlük kontrolü gerçek ekran yerleşimine ve hedef formata göre). Yalnız bozuk/yetersiz kaynağı değiştir; alakasız aşamaları durdurma.
3. **Render Öncesi Önizleme Kapısı (`preview_frames.py`):**
   - `python tools/preview_frames.py --images-dir <assets_dir> <preview_dir>` veya `--hyperframes-dir` / `--video` ile hızlı kare tahtası çıkar, gözle kontrol et. Kullanıcı önizleme onayı istemişse veya çözülmemiş yaratıcı karar varsa göster; normal işte iç kontrol yeterlidir.
4. **Parçalı Uzmanlık Yürütmesi (Yalnızca Gerekenler):**
   - Ekran kaydı / ham görüntü / kelime senkronu -> `genstudio-footage`
   - Görseller / 2D-3D motor seçimi -> `genstudio-visuals` + `genstudio-motion-craft`
   - Ses miksajı / kurgu / `.otio`-`.fcpxml` export -> `genstudio-audio-edit`
   - Altyazı / kinetik 9:16 başlıklar -> `genstudio-subtitles`
5. **Eleştirmen Denetimi (`genstudio-critic`) -> Düzeltme -> Final Master:**
   - `python tools/critic_pack.py <taslak.mp4> <critic_dir>` çalıştır, kareleri gözle denetle, eksikleri dürüstçe raporla.

## 3. Cihaz Bağımsızlık, Maliyet, İletişim ve Devamlılık
- **Ek ücret yok:** Yalnızca mevcut abonelikler ve ücretsiz/açık kaynak araçlar kullanılır. Ücretli API, yeni abonelik veya cloud render kredisi harcanmaz.
- **İsteğe bağlı bulut anahtarları (ücretsiz olduğu ayrıca doğrulanmışsa):** `tools/env_loader.py` mevcut ortam değişkenlerini veya Google Drive `GenStudio/.env` dosyasını otomatik okur (`GEMINI_API_KEY`, `CLOUDFLARE_*` vb.). Bulut seslendirme (`tools/tts_natural.py`) ve görsel üretimi (`tools/image_cloud.py`) yalnız hesap/model kotası ve ek ücret olmaması doğrulanmışsa kullanılabilir. API anahtarının bulunması ücretsiz kullanım kanıtı değildir.
- **Araç seçimi:** Kurulu ve uygun Blender, ComfyUI, Stable Diffusion, Adobe uygulaması, yerel GPU motoru, MCP, CLI veya yerleşik görsel üreticisi sırf araç türü yüzünden elenmez. Kalite, gerçek çalışabilirlik, maliyet, süre ve göreve uyumu karşılaştır; gereksiz kurulum yapma. Cihaz bağımsızlığı her cihazda aynı motoru kullanma zorunluluğu değildir.
- **Sade ve kısa iletişim:** Kullanıcıya iç sistem terimleriyle uzun soru listeleri (hangi teknik tür etiketi, `PROJECT.md` yazılsın mı vb.) yığma. İç teknik kararlar için en uygun varsayılanı önerip yalnızca gerçekten netleştirilmesi gereken yaratıcı/içerik kararlarını kısa ve sade Türkçe ile sor.
- **Google Drive + `PROJECT.md`:** Ham medya, sesler, onaylı görseller ve bitmiş çıktılar Google Drive proje klasöründe kalır; her aşama sonunda `PROJECT.md` güncellenir ki başka cihaz veya başka ajan (Claude, Codex, Antigravity, Kimi) kaldığı yerden devam etsin.
