# Ortak video projeleri

## Kategori ile başlatma

Yetkilendirilmiş bir istek ürün showreel’i, tasarım portfolyosu showreel’i veya kinetik marka filmi ise konuya göre [Motion Design Showreel](../playbooks/motion-design/motion-showreel.md) rotasını aç. Örnek video ve teknik tarif isteğe bağlıdır. Motor ve kalite kontrollerini `python tools/route_project.py --genre motion-showreel` komutuyla al. Diğer türleri `python tools/route_project.py --list` listeler.

Yeni bir showreel için kullanıcı bir proje yolu vermediyse önce bu cihazdaki mevcut ortak GenStudio Drive alanını doğrula. Açıkça ilgili mevcut proje varsa onu kullan. Yoksa tek ve doğrulanmış `GenStudio/Projects` veya `GenStudio Projects` kökünde konuya göre proje aç ve özetine yolu ekle. Birden fazla eşleşen proje veya erişilemeyen bir kök varsa yalnız bu konumu netleştir.

Genel kurallar her zaman geçerlidir. Google Drive dosya senkronizasyonu için kullanılır; GitHub yalnızca GenStudio'nun ortak kurallarını ve araçlarını taşır. Ayrı senkronizasyon yazılımı veya ücretli hizmet gerekmez.

## Tek görevli üretim akışı

Yeni, açıkça yetkilendirilmiş tam video işinde ortak controller bir kez `job.json`, `BRIEF.md`, proje iskeleti ve mevcut anlatım kaynaklarını oluşturur. Bunlar aynı görevin değişmez kimliği ve çalışma alanıdır. Üretim için ayrı ayrı GO istenmez; sonraki düzeltmeler aynı işi sürdürür. Metin istenmediği halde metni son teslim olarak verme.

`tools/production_run.py` komutları:

- `status --project <klasör>`: gerçek araç ve ses erişimi, mevcut dosyalar. İlk aşamada çalıştır; bir yetki komutu değildir.
- `voice --project <klasör> --style <stil>`: kesin metnin mevcut mekanik denetimi, kullanıcının seçtiği Gemini ses kimliği, aynı girdi için ses önbelleği ve master.
- `assemble --project <klasör> --scenes scenes/manifest.json --audio audio/master_48k.wav`: hazırlanmış sahnelerin ve sesin gerçek MP4 montajı. Manifest `[{"file":"scenes/01.mp4"}, ...]` biçimindedir. Bu adım görsel tasarımın yerine geçmez.
- `finish --project <klasör> --video exports/final.mp4`: gerçek medya, video özellikleri, güncel kalite kaydı, dosya hash'i ve varsa Drive geri okuması. Gerçek çıktı hazır olmadan tamamlanmış sayılmaz.

Hesap/ortam kurulumu bir defalık sahip yapılandırmasıdır, günlük video brief'inin parçası değildir. Mevcut bağlı Drive kökü `GENSTUDIO_PROJECTS_DIR` (yerel dizin) veya `GENSTUDIO_PROJECTS_REMOTE` (yetkili rclone uzak kökü) olarak tanımlanabilir. Uzak kök için mevcut rclone kimlik bilgileri gerekir; sırf Drive sohbet bağlayıcısının açık olması shell erişimi demek değildir. Mevcut `.env` dosyası bağlı kökün üstündeki `GenStudio/.env` veya `GENSTUDIO_ENV_FILE` / `GENSTUDIO_ENV_REMOTE` üzerinden okunur; anahtar değeri sohbete veya repoya yazılmaz. `GENSTUDIO_GEMINI_VOICE_ID` mevcut özel sesi seçer, `GENSTUDIO_GEMINI_MODEL` modeli seçer. Sahip tarafından doğrulanmış maliyet kaydı `GENSTUDIO_COST_EVIDENCE_FILE` üzerinden ortamlar arasında kullanılabilir. Açık doğal dilde ses maliyeti onayı, ilgili işte tek Gemini 3.8 Flash TTS çağrısı için gerçek kullanıcı olayından kaydedilir. Yeniden çağrı otomatik yapılmaz; aynı metnin üretilmiş sesi önbellekten kullanılır. Fiyat kaynağı: https://ai.google.dev/gemini-api/docs/pricing#gemini-3.8-flash-tts (18 Aralık 2026; duyurulan 2027 fiyatı üstünden ihtiyatlı tahmin). Bilinmeyen ücret veya geçersiz anahtar otomatik kabul edilmez. Yerel aktarım alanı, uzak kök yoksa yeni Drive projesi açılmış veya eşitlenmiş kabul edilmez. Platformun kendi izinleri geçerlidir.

## Çalışma klasörü

- Google Drive > GenStudio > Projects > ilgili video projesi. Kullanıcı mevcut bir Drive proje klasörü belirtirse doğrudan onu kullan; taşıma veya kopyalama yapma.
- Ev ve iş bilgisayarında aynı Google hesabındaki Drive for desktop klasörünü kullan. Sürücü harfi ve tam dosya yolu cihaza göre farklı olabilir. Belirli bir sürücü harfini varsayma.
- Ham görüntüler, sesler, metinler, düzenlenebilir kurgu dosyaları, çıktılar ve PROJECT.md ilgili video klasöründe kalır. Mümkün olduğunda proje içi göreli dosya yollarını kullan. Düzenleme yazılımı mutlak yol gerektiriyorsa yalnızca gerekli kaynakları yeniden bağla.
- Ajan, proje dışında geçici çalışma alanı kullanmak zorundaysa kalıcı dosyaları iş bitiminde aynı Drive klasörüne kaydetmeli; eşitlenmeden cihaz değiştirilmemeli. Drive'ın eşitlemesi tamamlanmadan tamamlandı deme. Aynı projeyi iki cihazda eşzamanlı düzenleme. Ham kaynakları koru; düzenlenebilir dosyaların önceki sürümlerini gerektiğinde sakla.
- Antigravity veya başka bir yerel ajan proje klasörünü sandbox dışında görüyorsa önce kullanıcının belirttiği tam proje klasörünü platformun çalışma alanına eklemesini iste ya da platformun o işlem için gerekli yerel erişim onayını sun. Drive yolu web araştırması değildir; sandbox'ı kendiliğinden aşma, bütün G: sürücüsünü açma veya web yetkisi uydurma. Gerçek hedefe yazıp dosya varlığını ve eşitleme durumunu doğrula; onay yoksa geçici çıktıyı dürüstçe bildir.
- iPad veya bağımsız bulut ortamı aynı Drive klasörüne okuma ve yazma erişimi sağlayabiliyorsa bu klasörü kullanır. Erişim yoksa projeye devam edebildiğini iddia etme. Google Drive bağlantısının bulunması tek başına video dosyalarını işleme veya geri kaydetme yeteneğini kanıtlamaz.

## Kaldığın yerden devam etme

Yetki verildikten sonra proje klasöründeki PROJECT.md dosyasını ve gerekli mevcut dosyaları incele. PROJECT.md yoksa ilk yetkilendirilmiş çalışma sırasında oluştur. Bu dosya sohbet dökümü veya genel hafıza değildir. Yalnızca sonraki ajanın işi sürdürebilmesi için gereken güncel proje bilgisini içerir:

- Video türü ve kullanıcının onayladığı brief (veya dosya yolu).
- Mevcut aşama ve tamamlanan işler.
- Kullanılan kaynakların, düzenlenebilir kurgu dosyasının ve son çıktının proje içindeki yolları.
- Kullanıcının bu video için onayladığı kararlar.
- Eksik kalan işler ve sıradaki adım.

Yetkilendirilmiş aşama tamamlandığında PROJECT.md dosyasını aynı klasörde güncelle. Başka cihaz veya başka ajan aynı dosyayı okuyarak devam eder. Önceki GO/-go izni taşınmaz. Genel kurallarda değişiklik ve kalıcı öğrenme ayrı onaya tabidir. Proje ilerlemesi kaydedilirken yeni üretim aşaması kendiliğinden başlatılmaz.

Google Drive for desktop resmi bilgi: https://support.google.com/drive/answer/13401938

Anlamlı test ve geri bildirimler [öğrenme akışı](../knowledge/LEARNING.md) uyarınca proje içi learning-history.jsonl'de kaynak referanslarıyla kaydedilebilir. Seçilmiş yöntem yükleme kayıtları da aynı projede kalır; bunlar paylaşılan wiki veya skill değildir. Ham medya ve PROJECT.md kaynakları kopyalanmaz.
