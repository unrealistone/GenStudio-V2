# Denetim bileşeni

Tek ortak kontrol: `policy.json` yetki sınıfları ve RULES.md maddelerine karşılık gelen denetim yöntemlerini, `core.cjs` karar mantığını, `hook.cjs` platform olayları ile yerel geçici oturum durumunu tanımlar. Model çağrısı veya API kullanmaz. Node.js ile çalışır.

## İşlem akışı

Ajan kullanıcıyla anlaşılmış işlem ve gerekli yetkileri kısa açıklamadan sonra son satırda `Yetki kapsamı: ...` olarak belirtir. İzin isimleri policy.json'da tanımlıdır. Kullanıcı tek başına veya cümle içinde açık `-go` komutunu yazar; düz GO ve BAŞLA kabul edilmez. Onaylanan sınıflara ait gerekli alt işlemler, onaylanan görev boyunca tekrar onay istemeden denetimden geçer. Çalışma sırasında kullanıcının soru sorması, ilerleme öğrenmesi, kapsam içi geri bildirim vermesi veya ara yanıtlarda mevcut yetki kapsamının belirtilmesi izni sıfırlamaz. Görev tamamlandığında ajan son satıra `Görev durumu: tamamlandı` yazar ve izin kapanır; verilen yetki başka bir göreve taşınmaz. Kullanıcının açık durdurma/geri çekme komutları (`DUR`, `STOP`, `İPTAL`, `KİLİTLE`, `yetkiyi geri çek`, `görevi bitir` vb.), mevcut kapsam dışına çıkan yeni yetki talebi (`Yetki kapsamı: ...` veya `Yeni yetki kapsamı: ...`), oturum sonu ve kesinti izni kapatır. Kural/politika değişikliği önceki izni geçersiz kılar. Her yeni kullanıcı turunda yetki durumuyla birlikte `control/rule-summary.md` içindeki kısa hatırlatma enjekte edilir; tam `RULES.md` (sonradan eklenenler dahil) bağlayıcıdır. Yerel oturum durumu kullanıcıya ait geçici yetki kaydıdır; konuşma içeriği veya öğrenilen bilgi saklamaz.

## İzin verilmeyen çağrılar için onay

Ortak karar mantığının izin vermediği geçerli araç çağrıları kullanıcı onayına yönlendirilir. Claude Code PreToolUse için yerleşik `ask`, Antigravity için yerleşik `force_ask` kullanılır. Codex ve Kimi hook API'leri yerleşik onay tetiklemeyi desteklemediğinden Windows'ta `approval.cjs` tek kullanımlık yerel onay penceresini açar. Claude ConfigChange ve PreSkillShellCommand aynı yerel pencereyi kullanır. Onay yoksa, pencere kapatılırsa, 90 saniye içinde cevap verilmezse veya yerel pencere açılamazsa çağrı ilerlemez. Windows dışındaki yerel pencere yolu desteklenmez. Platformun kendi sandbox, yönetilen politika ve izin kısıtları ayrıca geçerlidir. Denetim hataları ve geçersiz olaylar onayla geçilemez. Onay bir kapsam kaydı oluşturmaz veya mevcut kapsamı genişletmez. Gerçek platform oturumunda pencere ve kullanıcı yanıtı ayrıca doğrulanmalıdır.

## Platform bağlantısı

`../.claude/settings.json`, `../.codex/hooks.json` ve `../.agents/hooks.json` (Antigravity) proje kökünden otomatik keşfedilen platform bağlantılarıdır. `adapters/` altındaki dosyalar bunların ve Kimi Code CLI (`adapters/kimi.config.toml`) bağlantısının kaynak şablonlarıdır.

- **Claude Code:** Yerel oturumda ve tek repolu bağımsız bulut oturumunda kök ayarı okunur; Claude Projects konu oturumları ve çok repolu bulut oturumları aynı hook ayarını yüklemez. Kuralları `CLAUDE.md` içindeki `@RULES.md` ile yükler. Otomatik öğrenme proje ayarında kapalıdır. Güncel sürümde `onFailure: block` ve exec-form hook desteği gerekir.
- **Codex:** Yerelde güvenilen projede hook keşfeder; kişisel bulut oturumunda bu bağlantıya güvenilmez. Kuralları `RULES.md`'den türetilen `AGENTS.md` ile yükler.
- **Antigravity:** Proje klasörü çalışma alanı (workspace) olarak açıldığında `AGENTS.md` kurallarını, `.agents/skills/` yeteneklerini ve `.agents/hooks.json` denetimini otomatik keşfeder. Hook hata davranışı ve canlı tur akışı gerçek Antigravity oturumunda ayrıca doğrulanmalıdır.
- **Kimi Code CLI:** Proje kökündeki `AGENTS.md` dosyasını okur; ancak hook'lar proje kökünden otomatik yüklenmez, cihazdaki `~/.kimi-code/config.toml` dosyasına (`adapters/kimi.config.toml` şablonuyla) eklenir ve hata durumunda izin verir (fail-open).

İlk platform güven onayı ve gerçek ortam testi gereklidir. Yerel kopyalar açılmadan önce kullanıcı tarafından güncellenir; aktif iş sırasında otomatik `git pull` yapılmaz. Onaylı kural değişikliklerinden sonra `node control/sync-rules.cjs --write` ile `AGENTS.md` aynı değişiklikte güncellenir; `node control/sync-rules.cjs` eşleşmeyi sınar. Platform otomatik hafıza yazma, yerleşik web araçları veya diğer denetlenemeyen yolları kullanıyorsa bu yollar kapatılmalı veya ayrı doğrulanmış denetime bağlanmalıdır. Web araştırması yeteneğini kaldırıp uyumlu ilan etmek doğru değildir.

Açık kabuk isteklerinde korunan dosya/durum yolları, yetkisiz açık ağ çağrıları, arka plan işlemleri ve denetim dışı çalıştırma engellenir. Claude proje ayarı korunan dosyaların doğrudan düzenlenmesini ayrıca kullanıcı onayına bağlar; ConfigChange çalışan oturumda ayar değişikliği için ayrıca onay ister. Bu ek kontroller yalnızca açık istekleri ve platformun ilettiği olayları denetler; bir programın gizli yan etkilerini çözümlemez. Bu kontrol tek başına OS güvenlik sınırı değildir: çalıştırma yetkisi verilen kabuk komutunun iç işlemlerini, doğrudan hook dışı araçları ve aynı kullanıcı hesabında korunan dosyaları değiştirebilen süreçleri denetleyemez. Platformun gerçek izolasyon ve izin ayarları bu yolları ayrıca korumalıdır. Kalıcı bilgi ve yetenek dosyalarının doğrudan yazımı (AI Brain, wiki, skill, marka, playbook, knowledge), açık yazma komutları ve wiki.py index çağrısı ayrıca kalıcı kayıt kapsamı gerektirir; normal okumalar engellenmez. Bu denetim görünen yolları/komutları kapsar. Gerçek kullanıcı onayının anlamı, sembolik yollar, çalışma dizini bilinmeyen göreli yollar, gizli betik yan etkileri ve hook dışı yollar için kesin garanti değildir. Wiki içeriğinin kural gibi yorumlanmaması anlamsal davranıştır.

Kural 3–7 kapsamındaki anlamsal davranışlar RULES.md ile bağlayıcıdır; otomatik kesin karar olarak işaretlenmez. Yeni kural için policy.json'da uygulama yöntemi ve uygun test tanımlanır.

## Kural hatırlatması

- Her kullanıcı turunda on maddenin Türkçe özeti, teslim öncesi iç kontrol ve mevcut yetki durumu iletilir. JSON çıktısının tamamı (satır sonu dahil) en fazla 2000 UTF-8 bayttır; Türkçe harfler gerçek UTF-8 uzunluğuyla sayılır. Geçerli metin kesilmez.
- `rule-summary.md` başlığındaki SHA-256, LF biçimine normalleştirilmiş tam RULES.md'ye aittir. Tam metin değiştiğinde hatırlatma eski özeti güncelmiş gibi sunmaz, kullanıcıya bildirmeyi ister. Eksik/bozuk/aşırı uzun özet halinde yetki durumu ve tam kuralların bağlayıcılığı korunur, hata bildirilir; yetki kararı değişmez. `node control/test.cjs` ve `node control/sync-rules.cjs` güncellik ve boyut kontrolü yapar. Özet tüm kurallarla karşılaştırılıp açıkça onaylandıktan sonra parmak izi `node -e "const fs=require('fs');console.log(require('./control/reminder.cjs').rulesDigest(fs.readFileSync('RULES.md','utf8')))"` ile hesaplanıp özetin ilk satırına elle yazılır; otomatik güncellenmez.
- Claude Code, kökteki CLAUDE.md dosyasının `@RULES.md` içe aktarımı üzerinden tam metni doğal olarak başlangıçta ve sıkıştırmadan sonra yükler. Hook üzerinden aynı metin tekrar gönderilmez; Claude'un 10.000 karakterlik hook çıktı sınırı böylece aşılmaz. Codex, Antigravity ve Kimi için AGENTS.md ve mevcut oturum başlangıcı davranışı korunur.
- Canlı Claude doğrulaması: güncel yerel repoda yeni oturum aç, `/context all` içinde yüklenen kural dosyalarını kontrol et; `/compact` sonrasında kontrolü tekrarla. `/memory` ile dosyaları incele. Gerekiyorsa Claude Code'un `InstructionsLoaded` gözlem hook'u veya debug logu ile içe aktarımın başlangıç/sıkıştırma sonrasında gerçekten gerçekleştiğini doğrula. Dosyanın varlığı tek başına modelin kurallara uyduğunun garantisi değildir. Kuralların tamamını uygulamak zorunludur; anlamsal kaliteyi hook tek başına garanti edemez.

Resmi açıklamalar: https://code.claude.com/docs/en/memory ve https://code.claude.com/docs/en/hooks

## Test

`node control/test.cjs` ortak karar mantığını sınar. Gerçek platform uyumu için ayrıca kilitli okuma/web/yazma/komut, onaylanan kapsamda kesintisiz çoklu araç kullanımı, çalışma sırasında kullanıcı mesajı ve ara iletişimde yetkinin korunması, görev bitimi/iptal/kapsam değişiminde yetkinin kapanması, kapsam dışı işlem, başka oturum, kesinti, hook hatası, hafıza ve yapılandırma koruması sınanır. Geçmeyen platform/araç yolu uyumlu kabul edilmez.

Resmi platform başvuruları:
- https://code.claude.com/docs/en/hooks
- https://learn.chatgpt.com/docs/hooks
