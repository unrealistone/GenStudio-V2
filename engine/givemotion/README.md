# GenStudio içinde GiveMotion

Bu dalda yeni motion sahnelerinin ilk adayı GiveMotion 0.1.9. Kanal araştırması, metin, gerçek görüntüler, seslendirme, miks, altyazı ve teslim GenStudio'da kalır. Eski HTML, klip ve diğer motor seçimleri korunur.

## Kurulum ve deneme

Node 22, Python, FFmpeg ve ffprobe bulunan ortamda bir kere `npm run setup -- --with-givemotion` çalıştır. Mevcut Chrome için GIVEMOTION_CHROME tam dosya yolu olabilir. Paket npm ci ile kilitli sürümden gelir. Asıl yönergeler node_modules/givemotion/skills/givemotion altında kalır. Projenin AGENTS.md dosyasına yeni kurallar yükleme.

`npm run test:givemotion -- --sample demo.mp4` geçici proje açar. Özgün örnek animasyonu render eder, sentezlenmiş sayaç sesini bağlar ve son MP4'ü kontrol eder. Sağlayıcı, haber araştırması, TTS ve uzak depolama kullanmaz.

## Üretim

Önce görsel bağlamı ve mevcut işlemleri oku. Uygunsa visual için creative içinde HTML çıktısına bu operator nesnesini bağla.

```json
{"id":"gm-01","operation":"render","feature":"givemotion","source":"scenes/01/index.html","output":"scenes/01.mp4","duration":6,"fps":30}
```

HTML süresini ve ölçülerini işle eşleştir. Temizlenmiş kayıttaki kelime zamanlarını kullan. Her sahne için ayrı klasör aç. CSS ve JS aynı HTML'de olsun. Kaynakları doğruladıktan sonra proje içindeki /assets/ adreslerinden ya da sahne klasöründen çağır. Ağ, harici bloklar ve ayrı JS dosyaları kullanılmaz. Gerçek klip tek başına yeterliyse clip işlemini kullan.

GiveMotion sahne önbelleğini .gm-parts altında tutar. Sessiz MP4'ü scenes/manifest.json sırasına ekle. GenStudio'nun assemble işlemi son sesi ve varsa ASS altyazısını bağlar. Aynı kareleri ikinci bir motion motorunda oluşturma. GiveMotion çalışmazsa mevcut uygun motorun kendi biçimiyle ayrı sahne hazırla.

## Modal

CPU imajı Node, Chromium ve sabit GiveMotion sürümünü imaj kurulumunda alır. Kod hacmi için mevcut sync-code işlemi tools ve engine dizinlerini birlikte taşır. Dağıtım sonrası yetkili script_cpu işinin args alanı için örnek aşağıda. İş girdileri in altında olmalı. Bu komut tek sahneyi üretir, yerel üretim kaydının yerini tutmaz.

```json
["tools/givemotion_render.py","--html","in/demo.html","--out","out/demo.mp4","--width","1080","--height","1920","--duration","6","--fps","30"]
```
