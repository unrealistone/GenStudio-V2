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

6. **Onaylı öğrenmeleri otomatik seç:** knowledge/LEARNING.md akışını uygula. route_project.py raporundaki kapsamı brief'e göre netleştir; aktif kayıt varsa mevcut plan.json'a learning_context, tools[] aşaması ve tools/learning.cjs plan çıktısı ekle. Her ilgili üretim parçasından önce resolve ile yalnız o aşamanın seçilmiş yöntemi/notunu yükle. Yeni konu için önceki videoyu kopyalama. Alt görevde aynı seçim ve kapsamı devret. Boş indekste ek işlem zorunlu değil. Anlamlı deneme/geri bildirimin kaynaklarını proje içi learning-history.jsonl kaydına işle; her renderı veya sohbeti kopyalama. Kullanıcının -learn isteği için üretim yerine ayrı öğrenme incelemesi akışını kullan.

## 2. İlgili iş parçaları ve üretim sırasında kalite
Yeni yönetilen görevde mevcut bağlam otomatik yüklenir. Aşağıdaki adımlar işin gereksinimine göre seçilir, bütün türler için sabit sıra değildir. Kayıtlı iş parçalarında `production_run.py part/execute` kullanılır; sistem uygun kayıtlı aracı seçip çalıştırır. Kurulu motorlar (`HyperFrames`, `motion-kit`, `motion-doctrine`, `Three.js`/`cinematic-3d-video`, `subtitle-kit`, `map-kit`, `voice_pipeline.py`) varken sebepsiz derme çatma script yazılmaz. Onay penceresini önlemek için inline `python -c` yerine sabit `python tools/...` komutları kullanılır.

1. **Radyo Kurgusu & Kaba Kurgu (`01_story_radio.json`):** Önce yalnızca hikâye iskeleti (giriş–gelişme–sonuç), metin ve tempo kurulur (*Walter Murch sırası: Duygu → Hikâye → Ritim*). Sırf sesle akmayan kurgu görsele geçirilmez. Seslendirme metni **`genstudio-script`** skill'inin yolundan geçer (birincil kaynaktan malzeme, kanalın onaylı örnekleri, Türkçe cümle kuruluşu, ayrı doğruluk kontrolü, `tools/script_check.py`). `critic/script_pass.json` olmadan seslendirme çağrısı ve teslim kapısı geçmez.
2. **Storyboard & Sahne Bazlı Motor Seçimi (`02_storyboard_engines.json`):** Her cümle/vuruşun ne anlattığına göre en mantıklı **kurulu motor/skill** seçilir (gerçek ürün/haber → gerçek klip + dikeyde *restack*, görünmeyen mekanizma → 3D veya gerçek tracking'li şematik, sayı/kıyas → hareketli veri grafiği, mekân → harita, vurgu → kinetik tipografi) ve sahneleri bağlayan tek **taşıyıcı öğe** belirlenir. Gerçek ürün/haber videosunda AI ile uydurma ürün görseli yasaktır.
3. **Gerçek Kaynak Toplama + Sert Kapı (`asset_gate.py`):**
   - Açık arşivler -> `python tools/media_fetch.py ... --min-width 1920` veya gerçek resmi basın/lansman klipleri.
   - Tüm kaynaklar -> `python tools/asset_gate.py <assets_dir>` ile doğrulanır.
4. **Ses Hattı & Gürültü Kapısı (`voice_pipeline.py`):**
   - `python tools/voice_pipeline.py --raw <raw.wav> --out <vo_clean.wav> --music <bgm> --master <master.wav> --report <audio/voice_report.json>` (dip gürültüsü `-80 dB` üstündeyse durur).
5. **Parçalı Uzmanlık Üretimi (Kurulu Motorlarla):**
   - Ekran kaydı / ham görüntü / kelime senkronu -> `genstudio-footage`
   - Görseller / 2D-3D / hareketli grafik -> `genstudio-visuals` + `genstudio-motion-craft` + kurulu upstream (`HyperFrames`, `motion-doctrine`, `motion-director`, `cinematic-3d-video`)
   - Altyazı -> `genstudio-subtitles` (`engine/subtitle-kit/make_ass.py`)
   - Ses miksajı / `.otio`-`.fcpxml` -> `genstudio-audio-edit`
6. **Gerçek teknik kontrol:** Sahne, kaynak, ses ve hareketin kalite şartlarını ilgili parça hazırlanırken ve üretilirken uygula. Bitmiş dosyayı `production_run.py finish` ile gerçek teknik ölçüme ve teslim doğrulamasına al. Teknik PASS yaratıcı kalite kanıtı değildir; gerçekten yapılan izleme/dinleme gözlemlerini esas al. Yönetilen görevde ayrı denetmen ve `04_independent_critic.json` zorunlu değildir. Eski proje akışları mevcut doğrulamalarını korur.

## 3. Cihaz Bağımsızlık, Maliyet, İletişim ve Devamlılık
- **Ek ücret yok:** Yalnızca mevcut abonelikler ve ücretsiz/açık kaynak araçlar kullanılır. Kullanıcının ilgili görev için açıkça yetkilendirmediği ek ücretli API, yeni abonelik veya cloud render kredisi harcanmaz.
- **İsteğe bağlı bulut anahtarları (ücretsiz olduğu ayrıca doğrulanmışsa):** `tools/env_loader.py` mevcut ortam değişkenlerini veya Google Drive `GenStudio/.env` dosyasını otomatik okur (`GEMINI_API_KEY`, `CLOUDFLARE_*` vb.). Bulut seslendirme (`tools/tts_natural.py`) ve görsel üretimi (`tools/image_cloud.py`) yalnız hesap/model kotası ve ek ücret olmaması doğrulanmışsa kullanılabilir. API anahtarının bulunması ücretsiz kullanım kanıtı değildir.
- **Araç seçimi:** Kurulu ve uygun Blender, ComfyUI, Stable Diffusion, Adobe uygulaması, yerel GPU motoru, MCP, CLI veya yerleşik görsel üreticisi sırf araç türü yüzünden elenmez. Kalite, gerçek çalışabilirlik, maliyet, süre ve göreve uyumu karşılaştır; gereksiz kurulum yapma. Cihaz bağımsızlığı her cihazda aynı motoru kullanma zorunluluğu değildir.
- **Sade ve kısa iletişim:** Kullanıcıya iç sistem terimleriyle uzun soru listeleri (hangi teknik tür etiketi, `PROJECT.md` yazılsın mı vb.) yığma. İç teknik kararlar için en uygun varsayılanı önerip yalnızca gerçekten netleştirilmesi gereken yaratıcı/içerik kararlarını kısa ve sade Türkçe ile sor.
- **Google Drive + `PROJECT.md`:** Ham medya, sesler, onaylı görseller ve bitmiş çıktılar Google Drive proje klasöründe kalır; her aşama sonunda `PROJECT.md` güncellenir ki başka cihaz veya başka ajan (Claude, Codex, Antigravity, Kimi) kaldığı yerden devam etsin.

## Uygulama kontrolü
Bu skill'i uygularken, her adımdan önce ve adımı yaptıktan hemen sonra kendine sor. Bir maddeye "hayır" diyorsan devam etmeden o anda düzelt.
- `route_project.py` ile tür rotasını çıkardın ve marka profilini okudun mu?
- Yalnız bu videoya gereken playbook'ları mı okudun (bağlamı şişirmeden)?
- Her sahne/vuruş için motor, anlattığı şeye göre mi seçildi (gerçek haber → gerçek klip, mekanizma → 3D/şema, sayı → veri grafiği)?
- Metin `genstudio-script`, görsel `genstudio-visuals`+`genstudio-motion-craft`, altyazı `genstudio-subtitles`, ses `genstudio-audio-edit` yolundan mı geçiyor?
- Bitmiş dosya `production_run.py finish` ile ölçülüp teslim ediliyor mu?
