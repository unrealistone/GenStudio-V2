# GenStudio native atölye

Avenox'un yayımladığı tek şef, ortak proje dosyası, native üretici ve teknik kapı yaklaşımı. Orijinal MIT kaynaklar studio/upstream altında. Eski üretim araçları ve skill'ler korunmuştur.

Proje konfigürasyonları Claude Code, Codex ve Antigravity için genstudio_workshop girişini tanımlar. Eski form/plan/uzman hook döngüleri varsayılan akıştan çıkarılmıştır. Yeni oturum açılmalıdır. Kullanıcı formu ve plan onayı MCP elicitation ile alınır; görünüm istemciye bağlıdır. Eski projeler ve eski controller kodu geri dönüş için korunur.

Yerel hazırlık ilgili GiveMotion ve Python bağımlılıklarını kurar; FFmpeg sistemde yoksa bunu bildirir. Ücretli sağlayıcı ve Modal otomatik kullanılmaz. Gerçek SAHİ fontları ve referansları mevcut yerel klasörlerden aranır; eksikler üretilmez. Yeni çalışma dosyaları .genstudio/workshop altında tutulur.

Aday kapsamı: sıfır ek maliyetli video/ses/metin. Drive aktarımı native izinli bağlantı üzerinden yapılır; otomatik Drive teslimi bu sürümün MCP sunucusunda yoktur. 3D ve diğer iş türlerinin yeni atölye uyarlaması yapılmamıştır. Native hook bir güvenlik izolasyonu değildir.

Test: npm run test:workshop. Bu testler kontrol akışını ve MCP mesaj protokolünü sınar. Windows gerçek istemci formu, gerçek TTS/render, görsel kalite, senkron ve limit karşılaştırması ayrı uçtan uca kabul testidir; yalnız bu testlerle doğrulanmış sayılmaz.
