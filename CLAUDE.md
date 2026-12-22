# GenStudio

@RULES.md

## Native çalışma düzeni

GenStudio'nun video, ses ve senaryo işleri için tek etkin üretim girişi genstudio_workshop MCP sunucusudur. Eski controller, visualize widget, harici tarayıcı, komut kapıları ve ayrı uzman raporu döngüsü bu akışta kullanılmaz. Mevcut işin teknik hatasında yeni form açma.

- Gerçek yeni üretim isteğinde genstudio_workshop.open_project ile kullanıcının isteğini aynen gönder; konuya uygun yaratıcı tercihler gerçek formda gösterilir. Kullanıcı cevabı yerine ajan onay yazamaz. İstemci formu desteklemiyorsa üretimi başlatma ve bunu açıkça belirt.
- Form onaylanınca aynı id ile prepare çalıştır. Gerçek çalışma klasörü ve araç kataloğu dönmeden plan yazma. Kurulabilir yerel araçları önce hazırla; ücretsiz anahtar yoksa ücretli anahtara veya Modal'a otomatik geçme.
- Sadece ilgili aşamanın context çıktısını ve mevcut skill'ini kullan. SAHİ için gerçek fontları, logo, marka kılavuzu ve referansları kullan; referans görsellerini gerçekten incele. Avenox'un orijinal çalışma belgeleri studio/upstream altında; yalnız ilgili yöntemi gerektiğinde oku.
- Tek şef ve tek ortak plan; gerektiğinde native alt ajanlara bağımsız gerçek araştırma, metin, ses tasarımı, görsel/sahne ve kurgu parçalarını dağıt. Alt ajan aynı formu veya planı açmaz. Sabit sayıda uzman raporu, tüm skill'leri tekrar okutma, rapor biçiminde yeniden yazdırma yok. Bağlam ve gerçek çıktılar ortak dosyadadır.
- Haber için güncel kaynakları araştır; read_source ile gerçek metni getir. write_artifact ile script/material.md ve claims.json oluştur. Üretim öncesi planı approve_plan ile gerçek kullanıcıya bir kez göster. Plan kapsamı değişmedikçe yeni onay isteme.
- Kayıtlı araçları prepare_part / execute ile çalıştır. Yalnız plan girdilerini ve izinli çıktı dosyalarını write_artifact ile yaz. Yetki, kaynak kanıtı, kilitli plan ve doğrulama kayıtlarını doğrudan değiştirme.
- Gerçek video, ses, kare, altyazı ve teknik ölçümden doğrula. Başarısız iş parçasını düzelt, bitmiş çıktıları tekrar üretme. Üretilmiş dosya yerine raporu teslim etme.
- Ayrıntılı çağrı sözleşmesi studio/native-router.md dosyasındadır. Genel sohbet ve inceleme form gerektirmez. Yeni atölye yalnız sıfır ek maliyetli video/ses/metin kapsamındadır; diğer üretim türlerini destekleniyormuş gibi gösterme. RULES.md kuralları geçerlidir; native istemcinin gerçek izolasyon sınırlarını aşan garanti verme.
