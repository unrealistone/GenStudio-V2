# Yaratıcı kararın doğrudan üretim girdisi olması

## Sabit uygulama sözleşmesi

- Kullanıcı talebi, mevcut onaylı örnekler, ilgili skill ve AI Brain verisi gerçek girdilerdir. Önceki başarılı örneği şablona çevirmemek gerekir.
- Analiz bir kalite puanı, yazılı makbuz veya ayrı denetmen değildir. Yaratıcı karar, üretilen parçanın somut içeriği veya çalıştırılan aracın gerçek parametresidir.
- Aynı ortak mekanizma metin, hareketli sahne, ses ve diğer kayıtlı yaratıcı parçalar için kullanılır. Basit teknik işlemlere gereksiz karar dosyası dayatılmaz. Sabit video motoru, sabit sahne sırası, yeni sağlayıcı/abonelik ve ayrı kullanıcı onayı yoktur.
- Yetki, maliyet, kaynak doğrulama, mevcut araçlar, marka bilgisi ve öğrenme kayıtları korunur. Onaylı bilgi değişmez; proje kararı proje içinde kalır. Yalnız istenen teslim üretilir.
- Yaratıcı kalite modelin karşılaştırmasına ve zamanla kullanıcı tarafından geliştirilen çıtaya bağlıdır. Kodun kesinleştirdiği şey, seçilmiş gerçek parçalar ve araç girdileridir. Teknik test estetik başarı sayılmaz.

## Mevcut yürütücü üzerinden kullanım

Her ilgili SKILL.md gövdesinden en az 12 karakterlik gerçek bir alıntıyı aynı bağlam yolundan ayrı bir basis öğesi olarak al. Başlık ve YAML geçmez. Her birini gerçek segment veya parametreye from_basis ile bağla. Haber anlatımının her cümlesini iki farklı alan adından okunmuş gerçek alıntılarla claims.json içinde birebir temellendir. Araştırma verisini script/material.md içinde, işlem taleplerini parts/ altında tut. Üretim dosyalarını yalnız ortak yürütücü oluştursun.

1. Görevin otomatik bağlamını ve araştırma malzemesini kullan. Bir parçanın bağlamını tekrar gerektiğinde `production_run.py part --project <klasör> --request <json>` üzerinden `{"operation":"creative","phase":"script","context_only":true}` ile al.
2. Önemli yaratıcı kararı alırken gerçek alternatifleri üret. Metin skill'inin haber açılarında üç somut açılış, mevcut örneklerle ve haber malzemesiyle karşılaştırılır. Diğer yaratıcı parçalarda sayı, biçim ve yöntem işe bağlıdır. Her haber adayında doğrudan ilk segmentin `from_basis` alanını haber malzemesi ve anlatım kaynağına birlikte bağla. Seçilen açılış, sahne kodu veya araç girdisi gerçekten kullanılmalıdır.
3. Aynı `part` komutuna aşağıdaki tipte proje içi karar dosyası ver. Kaynak alıntısı gerçek dönen bağlamdan alınır, uydurulmaz. Örnek alan yapısıdır; konu ve üslup kalıbı değildir.

```json
{
  "id":"story",
  "operation":"creative",
  "phase":"script",
  "goal":"İşe özel anlatım hedefi",
  "candidates":[
    {
      "id":"a",
      "direction":"Bu yaklaşımın işe özgü gerekçesi ve akışı",
      "basis":[{"source":"script/material.md","quote":"Gerçek malzemedeki birebir ifade","value":"Bu habere özel gerçek giriş cümlesi."},{"source":"script/style_context.md","quote":"İlgili onaylı örnekteki birebir ifade","value":"Bu habere özel gerçek giriş cümlesi."}],
      "artifact":{
        "format":"story","path":"01_story_radio.json",
        "metadata":{"genre":"shorts-kinetic","channel":"teknoloji","acts":["İşe özel yapı"]},
        "segments":[{"id":"opening","from_basis":[0,1]},{"id":"next","direction":"Seçilen akışın sıradaki parçası"}]
      }
    }
  ],
  "selected":"a"
}
```

Haber için mevcut skill'deki diğer gerçek giriş alternatiflerini ekle; kullanıcı açılışı aynen belirttiyse yalnız brief'teki birebir metni `fixed_opening` olarak kullan. Sahne veya başka yaratıcı dosya için `format:"text"`, gerçek proje içi çıktı yolu, gerektiğinde literal kod/parametre parçaları, serbest içerik parçaları ve seçilen mevcut teknik işlem için `operator` alanı (normal work-unit request) kullan. Yalnız araç tercihi gereken yaratıcı parçada artifact olmadan gerçek operator yeterlidir.

Her seçenekte ilgili uzmanlık bağlamından gelen somut değer, gerçek parça için `from_basis` (dayanak dizisinin sıfır tabanlı indeksleri) ile bağlanır; haberde malzeme de gerçek girdiye bağlanır. Araçta desteklenen bir üretim parametresi de `{"from_basis":[0]}` biçiminde bağlanabilir. Bağlanan değer derlenir, ayrı beyan/rapor değildir. Kod bu değerin kullanıldığını sağlar; modelin çıkarımının anlamsal doğruluğunu tek başına kanıtlamaz.

4. `part` dönüşündeki **producer_input** seçilmiş gerçek girdidir. Aynı model, yeni denetmen olmadan, yalnız seçilen değişken parçaları işin doğal akışı içinde yazar. `execute --project ... --request ...` çağrısına örneğin `{"id":"story","operation":"creative","fills":{"next":"İkinci bölümün gerçek içeriği."}}` ver. Sistem parçaları seçilen sırayla ve değiştirilemez literal açılışla birleştirir; seçilen operator varsa gerçek oluşturulan dosyayı ona aktarır. Seçim kimliği ve kaynaklar sonradan değiştirilemez. Sahne kodu/birleştirme parçaları ve araç seçenekleri işiyle birlikte değişir.
5. Mevcut teknik ve kaynak doğrulamalarını yalnız kendi işlevleri için kullan. Okuma/doğruluk kontrolünün geçmesi üslup kanıtı değildir. Görsel/işitsel kaliteyi ancak gerçek ürünü değerlendirerek öğreniriz. Kullanıcıya üretim karar dosyası veya denetim raporu değil, istenen çıktı verilir.

### Kurgu girdileri

- Ses miksinde `operation: audio` için `source` temiz sestir. Gerekiyorsa `music` ve `sfx_plan` dosyalarını aynı işleme ver. Efekt planındaki `file` yolları plan dosyasına göre çözülür. Dosyalar proje içinde kalır.
- Kurguya seçilen miksin gerçek yolunu `audio` olarak geçir. Zamanlı ASS altyazısı ayrı üretildiyse `operation: assemble` isteğinin `captions` alanına veya komutta `--captions` seçeneğine ver. Sahneye önceden işlenmiş yazıyı iki kez bindirme.
- Sahi haberinde açılışı somut olaydan kur. O3 yalnız dil örneğidir. Örneklerin kelimelerini, iddialarını veya tepkilerini yeni habere taşıma. Seslendirme isteğinde metne özgü tempo, duygu ve vurgu yönergesini `style` alanında belirt.

## Test ve kapsam

Yeni kod için `npm run test:creative`; ortak hook ve gerçek yürütücü entegrasyonu için `npm test` ve `npm run test:production`. Birim testler seçilmiş açılışın ve sıralamanın gerçekten çıktıda olmasını, kaynak ve hedef doğruluğunu, seçimin başka çağrı ile değiştirilmemesini, ortak görsel araç çağrısını ve metin/konu isteğinin tam video isteğine dönüştürülmemesini sınar. Canlı modelde ilk metnin/ilk sahnenin önceki onaylı örneklerle kalitesi, süre ve kota karşılaştırması ayrı gerçek üretim deneyidir; birim testi bunu kanıtlamaz. Ortak yürütücüye bağlı olmayan harici araçlar ve sohbet içinde doğrudan üretilen serbest içerikler için zorunlu uygulama kapsamını abartma. Bulut ortamında yerel AI Brain erişilemiyorsa mevcut bağlı Drive üzerinden ilgili notları al; erişim yoksa `kanitlar.md` özetini kullan ve okunduğunu iddia etme.
