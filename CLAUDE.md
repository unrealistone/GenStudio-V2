# GenStudio

@RULES.md

Kuralların otomatik yüklenmesi işlem izni değildir. Yetki denetiminin çalışmadığı bir ortamı doğrulanmış sayma.

Video projelerinde, kullanıcının belirttiği Google Drive proje klasörünü doğrudan çalışma dizini olarak kullan. İşe başlama yetkisi verildikten sonra projects/README.md talimatlarını ve varsa proje klasöründeki PROJECT.md dosyasını oku. İş tamamlanınca proje durumunu aynı klasörde kaydet; yeni işe başlama izni taşınmaz. Klasör erişilemiyorsa başka yerde yeni kopya açıp eşitlendiğini iddia etme.

Her yetkili işte önce GenStudio kökündeki `node tools/capabilities.cjs --query "işin konusu"` ile kurulu yetenekleri değerlendir; ilgili skill ve repo talimatını oku, gerçek aracı küçük bir denemeyle doğrula ve kullan. Yeni kurulan aracın konumunu mevcut görev planına ekle, envanteri `--path` ile tazele. Uygun kurulu çözümü sebepsiz yeniden yazma. Kullanılamıyorsa somut engeli bildir, kendi yöntemine sessizce geçme. Teslimden önce araç çağrısı, çıktı ve kaliteyi doğrula. Video yönlendiricisi bu genel keşfi değiştirmez. Kullanıcının belirttiği yerel proje klasörünü platformun çalışma alanına eklemesini iste yalnız gerekiyorsa; sandbox dışı yerel erişim web araştırması değildir. Platform onayını atlama. Alt ajan görevi ana görevle sınırlıdır; alt ajan kendisine -go üretemez.
