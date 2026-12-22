# GenStudio native atölye adayı

Bu dalın amacı Avenox'un yayımladığı tek şef + dosya sözleşmesi + gerçek istasyon çıktıları + teknik kapı yaklaşımını kullanmak. Yeni bir LLM orkestratörü yok. Ana ajan kendi native alt ajan/workflow mekanizmasını kullanır; her alt ajan gerçek çıktı üretir. Eski GenStudio üretim araçları, marka dosyaları, teknik kapılar ve skill'ler değiştirilmeden korunur.

## Kaynak

- upstream/ajanla-video-kurgu: Avenox'un MIT skill, referans ve şablonlarının sabit sürümü.
- upstream/avenoxskills: ilgili özgün üretim ve delegasyon skill'leri.

MacOS'a özgü komutları Windows'ta otomatik çalıştırma; Avenox'un kişisel marka görünümünü kopyalama.

## Tek sorumluluk

- MCP form ve plan onayı: yerleşik elicitation, kullanıcı yanıtı. Tool input değişikliği veya dış tarayıcı yok.
- Yerel hazırlık: gerçekten kurulu araçları kontrol eder, ilgili eksik GiveMotion bağımlılığını mevcut lock dosyasıyla kurar. Yarım proje aynı kimlikle yeniden hazırlanabilir; eski yarım klasör korunur.
- Dosya sözleşmesi: mevcut production_run.py ve roadmap sözleşmesini kullanır. Planı bir kez onaylatır. Ayrı uzman raporu zorunlu değildir; alt ajanların işi üretimdir.
- Yürütücü: mevcut gerçek teknik kapıları, medya ve ses kontrollerini korur. Hiçbir yeni ücretli sağlayıcıya izin vermez. Modal otomatik kullanılmaz.

## Aday sürüm, canlı sisteme geçiş değil

MCP server entrypoint: node studio/mcp.cjs. Sunucu stdio üzerinden 2025-11-25 elicitation form sözleşmesini kullanır; sunum (slider, layout, koşullu alan görünürlüğü) istemciye bağlıdır. Her istemcide gerçek UI testi gerekir. Bu sürüm yalnız 0 ek maliyetli video/ses/metin için tasarlanmıştır. Eski projeler ve eski form sunucusu değiştirilmez.

Mevcut root hook ve talimatları bu committe bilerek değiştirilmedi: eski controller ile yeni MCP sunucusunun beraber etkinleştirilmesi desteklenmez. Önce ayrı test ortamında yerel sunucu, gerçek host formu, eski motorla uçtan uca üretim ve maliyet/scope kontrolleri doğrulanmalı; sonra root entrypoint tek seferde değiştirilmelidir. Üretim için main'e merge edilmemiştir.

Açık kabul testleri: Windows gerçek MCP formu; SAHİ referans/font erişimi; 15 saniyelik haber videosu, gerçek ses ve senkron; mevcut onay ve güvenlik kurallarının yeni native kapsamda eksiksiz korunması; Drive teslimi; üç istemci uyumu; limit ve süre karşılaştırması. Bu aday bunları geçmiş sayılmaz.
