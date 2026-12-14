# GenStudio

@RULES.md

Kuralların otomatik yüklenmesi işlem izni değildir. Yetki denetiminin çalışmadığı bir ortamı doğrulanmış sayma.

Video projelerinde, kullanıcının belirttiği Google Drive proje klasörünü doğrudan çalışma dizini olarak kullan. İşe başlama yetkisi verildikten sonra projects/README.md talimatlarını ve varsa proje klasöründeki PROJECT.md dosyasını oku. İş tamamlanınca proje durumunu aynı klasörde kaydet; yeni işe başlama izni taşınmaz. Klasör erişilemiyorsa başka yerde yeni kopya açıp eşitlendiğini iddia etme.

Bir konu araştırılıp seslendirme metni, senaryo veya haber anlatımı yazılacaksa yetkili işte önce `.agents/skills/genstudio-script/SKILL.md` okunur ve o yol izlenir. Yetkili görev için Drive'daki `GenStudio/Projects` altında proje klasörü açmak ve içine iş dosyalarını yazmak görevin normal parçasıdır; RULES.md madde 8'deki kalıcı kayıt sayılmaz.

Yetkili işte ihtiyaca göre kurulu yetenekleri değerlendir; `node tools/capabilities.cjs --query "işin konusu"` isteğe bağlı yardımcıdır, ayrıca araç izni vermez veya gerektirmez; ilgili skill ve repo talimatını oku, gerçek aracı küçük bir denemeyle doğrula ve kullan. Yeni kurulan aracın konumunu mevcut görev planına ekle, envanteri `--path` ile tazele. Uygun kurulu çözümü sebepsiz yeniden yazma. Kullanılamıyorsa somut engeli bildir, kendi yöntemine sessizce geçme. Teslimden önce araç çağrısı, çıktı ve kaliteyi doğrula. Video yönlendiricisi bu genel keşfi değiştirmez. Kullanıcının belirttiği yerel proje klasörünü platformun çalışma alanına eklemesini iste yalnız gerekiyorsa; sandbox dışı yerel erişim web araştırması değildir. Platform onayını atlama. Alt ajan görevi ana görevle sınırlıdır; alt ajan kendisine -go üretemez. Alt görev verirken kapsamı ve RULES.md'nin tüm 10 maddesinin devredilen işte bağlayıcı olduğunu açıkça aktar; alt ajan tam kuralları kontrol ederek çalışır. Kurallar yüklenmediyse yalnız etkilenen adımı bildir.

AI Brain ve diğer korunan klasörler okuma kaynağıdır, normal üretim komutlarının çalışma dizini değildir. Normal betik, web indirme, modelleme, render, doğrulama ve alt ajan işlemlerini yetkili proje veya geçici çalışma klasöründe yap; korunan kaynakları mutlak yolla oku. Denetim çalışma dizini düzeltmesi isterse kullanıcıya onay sorma, uygun çalışma diziniyle yeniden dene. Gerçek kalıcı değişiklik hedefini gizleme veya başka konuma taşıma; o işlem için ayrı onay al.

Öğrenme: tek başına -learn yeni inceleme isteğidir; -go gelene kadar işlem yapma. -learn -go yalnız inceleme/taslak yetkisi verir. knowledge/LEARNING.md akışını uygula; ayrı açık onay ve -go olmadan kalıcı bilgi/yetenek değişikliği yapma. Normal yeni görevde -go sonrası tür rotası, mevcut marka/skill ve aşama bazlı öğrenme seçimi (tools/learning.cjs) kullanılır; ilgili kapsamı/kanıtı yükle, önceki videoyu şablonlaştırma. Öğrenme seçimi aktifse mevcut plan.json ve alt görev kapsamına işle. Kullanıcıdan ek teknik komut veya etiket isteme.
