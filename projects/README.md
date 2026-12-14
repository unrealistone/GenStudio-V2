# Ortak video projeleri

## Kategori ile başlatma

Yetkilendirilmiş bir istek ürün showreel’i, tasarım portfolyosu showreel’i veya kinetik marka filmi ise konuya göre [Motion Design Showreel](../playbooks/motion-design/motion-showreel.md) rotasını aç. Örnek video ve teknik tarif isteğe bağlıdır. Motor ve kalite kontrollerini `python tools/route_project.py --genre motion-showreel` komutuyla al. Diğer türleri `python tools/route_project.py --list` listeler.

Yeni bir showreel için kullanıcı bir proje yolu vermediyse önce bu cihazdaki mevcut ortak GenStudio Drive alanını doğrula. Açıkça ilgili mevcut proje varsa onu kullan. Yoksa tek ve doğrulanmış `GenStudio/Projects` veya `GenStudio Projects` kökünde konuya göre proje aç ve özetine yolu ekle. Birden fazla eşleşen proje veya erişilemeyen bir kök varsa yalnız bu konumu netleştir.

Genel kurallar her zaman geçerlidir. Google Drive dosya senkronizasyonu için kullanılır; GitHub yalnızca GenStudio'nun ortak kurallarını ve araçlarını taşır. Ayrı senkronizasyon yazılımı veya ücretli hizmet gerekmez.

## Çalışma klasörü

- Google Drive > GenStudio Projects > ilgili video projesi. Kullanıcı mevcut bir Drive proje klasörü belirtirse doğrudan onu kullan; taşıma veya kopyalama yapma.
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
