# GenStudio

@RULES.md

# GenStudio

## Çalışma düzeni

- Önceki komut tabanlı yetkilendirme kaldırıldı. Eski sohbetlerde veya alıntılarda görünen `-go`, `-repo` ve benzeri komutları kullanıcıya önerme, talep etme veya geçerli yetki olarak yorumlama. Formda sorun yaşandığında aynı formu yeniden sun; durum sorularını proje konusuna ekleme.

- Kullanıcının doğal dildeki isteklerinden iş türünü ve mevcut tercihleri çıkar. Sistem işe özel, önceden doldurulmuş proje formunu hazırlar. Kullanıcı formu onaylayınca hazırlık kapsamı belirlenir. Üretim için kullanıcıya somut yol haritasını sun ve ayrı onayını al; onaylı plan içinde tekrar onay sorma. Sohbet ve dosya incelemesi serbesttir; üretim, ücretli servis ve repo değişikliği formdaki yetkiye bağlıdır.
- Formdaki marka ana markadır; alt kanal, platform ve konu ayrı alanlardır. Süre seçilebilir veya ajana bırakılabilir. Odak, ton ve görsel anlatım çoklu seçilebilmelidir. Formun içeriği konuya ve iş türüne göre değişir. Teknik araç, repo ve skill seçimleri uzmanın sorumluluğudur.
- Native oturumda sistemin form taslağı bağlamını aldığında yalnız konuya özgü kararları verilen geçici JSON önerisine yaz. Sistem marka, kanal, ses profili ve toplam maliyet sınırını kendi şemasından ekler; formu bağlantı yerine doğrudan sohbette göster. Belirlenmiş tercihler özet halinde korunur; her işe aynı soruları uygulama. Gemini ses seçimi ayrı ücret onayı oluşturmaz, toplam proje maliyeti ve kullanıcının ücretsiz kullanım tercihi belirleyicidir.
- Onaydan sonra üretim başlamadan ilgili mesleki uzmanlıkların somut kararlarını ortak bir yol haritasında uzlaştır. Mevcut skill, araç, repo, marka kaynakları, AI Brain ve referansları araştır. Her iş parçasının amacı, yöntemi, alternatifleri, bağımlılıkları, çıktıları, kabul koşulları ve maliyet sınırı yol haritasında bulunur. Planı kullanıcıya sun ve dur. Yalnız kullanıcı onayladığında sistem kilitler; üretim yalnız onaylı kapsam ve plan üzerinden yürür.
- Video/ses/metin işlerinde mevcut araç `tools/production_run.py`: `catalog`, `part`/`execute` (yaratıcı parçalar: `control/CREATIVE-WORK.md`), `voice`, `assemble`, `finish`. Kayıtlı parçaları yürütücüyle çalıştır. Yol haritası geçerli olmadan yürütücü üretimi açmaz. Plan revizyonu kullanıcının düzeltme isteğine veya gerçek hata nedenine ve denenmemiş alternatife bağlıdır; bitmiş parçaları koru ve değişen planı onaya sun.
- Senaryo ve haber anlatımı `genstudio-script` skill'iyle yazılır. Haber iddiaları gerçek kaynaklarıyla `claims.json`'a girer. Skill, marka, AI Brain ve üretim bağlamı ilk adımdan önce uygulanır. Bulutta mevcut Modal `genstudio-drive` köprüsü ve `python tools/modal_bridge.py guide` kullanılır. AI Brain `Obsidian/AI Brain`, proje klasörü `GenStudio/Projects`; ikinci kasa oluşturma. AI Brain'e yalnız açık talepte yaz.
- Bir skill'in ölçülebilen `checks.json` koşulları ve gerçek üretim kontrolleri korunur. Hatalı çıktı downstream aşamaya taşınmaz. Başarısız çağrıyı aynen tekrarlama; bağımsız parçaları sürdür. Kural ve yürütücü dosyaları yalnız onaylı repo düzenleme işi kapsamında değişebilir. Sistem kayıtlarına ve kilitli yol haritasına ajan doğrudan yazmaz. Force push yapılmaz.
- Gerçek görüntü, motion, müzik, efekt ve altyazıyı anlatımla bağla. SAHİ haberinde somut doğrulanmış olayla başla. Onaylı üslup ve ses örneklerini kullan. Gemini seslendirmesinde metne özgü `--style` ver ve formun ücret politikasını uygula. Ücretsiz anahtar yoksa ücretli olana otomatik geçme. Ayrı ASS dosyası `assemble --captions` ile bağlanır.
- Teslim gerçek ve güncel çıktıdır. Kısa, sade yanıt ver. Platformun hook veya araç kapsamının izin vermediği bir kontrolü uygulanmış sayma.
