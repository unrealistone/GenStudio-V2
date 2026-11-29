# Denetim bileşeni

Tek ortak kontrol: `policy.json` yetki sınıfları ve RULES.md maddelerine karşılık gelen denetim yöntemlerini, `core.cjs` karar mantığını, `hook.cjs` platform olayları ile yerel geçici oturum durumunu tanımlar. Model çağrısı veya API kullanmaz. Node.js ile çalışır.

## İşlem akışı

Ajan kullanıcıyla anlaşılmış işlem ve gerekli yetkileri kısa açıklamadan sonra son satırda `Yetki kapsamı: ...` olarak belirtir. İzin isimleri policy.json'da tanımlıdır. Kullanıcı ayrı bir mesajda GO veya BAŞLA yazar. Aynı turdaki onaylanmış sınıflara ait gerekli alt işlemler tekrar onay istemeden denetimden geçer. Normal kullanıcı mesajı, oturum sonu ve kesinti izni kapatır. Kural/politika değişikliği önceki izni geçersiz kılar. Yerel oturum durumu kullanıcıya ait geçici yetki kaydıdır; konuşma içeriği veya öğrenilen bilgi saklamaz.

## Platform bağlantısı

`adapters/` altındaki dosyalar platformun yerel hook yapılandırması için şablondur. Kullanıcının ortamında yüklenip doğrulanmadan aktif yapılandırma olarak kullanılmaz. Claude Code için güncel sürümde onFailure:block ve exec-form hook desteği gerekir. Codex için hook güveni ve araç kapsaması kontrol edilir. Platform otomatik hafıza yazma, yerleşik web araçları veya diğer denetlenemeyen yolları kullanıyorsa bu yollar kapatılmalı veya ayrı doğrulanmış denetime bağlanmalıdır. Web araştırması yeteneğini kaldırıp uyumlu ilan etmek doğru değildir.

Bu kontrol tek başına OS güvenlik sınırı değildir: çalıştırma yetkisi verilen kabuk komutunun iç işlemlerini, doğrudan hook dışı araçları ve aynı kullanıcı hesabında korunan dosyaları değiştirebilen süreçleri denetleyemez. Platformun gerçek izolasyon ve izin ayarları bu yolları ayrıca korumalıdır. Kural 3–7 kapsamındaki anlamsal davranışlar RULES.md ile bağlayıcıdır; otomatik kesin karar olarak işaretlenmez. Yeni kural için policy.json'da uygulama yöntemi ve uygun test tanımlanır.

## Test

`node control/test.cjs` ortak karar mantığını sınar. Gerçek platform uyumu için ayrıca kilitli okuma/web/yazma/komut, onaylanan kapsamda kesintisiz çoklu araç kullanımı, kapsam dışı işlem, başka oturum, kesinti, hook hatası, hafıza ve yapılandırma koruması sınanır. Geçmeyen platform/araç yolu uyumlu kabul edilmez.

Resmi platform başvuruları:
- https://code.claude.com/docs/en/hooks
- https://learn.chatgpt.com/docs/hooks
