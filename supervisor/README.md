# GenStudio: bağımsız yürütme ve teslim yetkisi

`RULES.md` aynen bağlayıcıdır. Bu çalışma yolu yalnızca video projeleri içindir. Mevcut native hook'lar ve yetenekler korunur, fakat hook'lar bir güvenlik sınırı veya tamamlanma garantisi değildir. Serbest Codex Desktop/Claude/Antigravity/Kimi sohbetine bu repo açıldığı için aşağıdaki denetim kendiliğinden çalışmaz.

## Mimari

- **Owner/controller**: kullanıcı hesabında, korunan bir Git commit kopyasında çalışır. Gerçek GO ve onaylı brief'i alır; mevcut `route_project.py` ile tür rotasını seçer. Her aşamayı yalnız kendisi açar, süre ve tekrar sınırını uygular, gerçek FFmpeg/FFprobe ölçümleri yapar. Özel anahtar ve yetki durumu yalnız bu hesaptadır.
- **Producer**: ayrı, yönetici olmayan işletim sistemi hesabı. Plan, gerekiyorsa metin, sonra video ve düzenlenebilir proje üretir. Denetçi rolüne veya imza anahtarına erişemez. Üretim adaylarını yerel broker'a yükler; kendisi teslim onayı vermez.
- **Reviewer**: başka bir yönetici olmayan işletim sistemi hesabı. Üreticinin yazamadığı ayrı yetkiyle aynı brief ve hash'li gerçek adayları alır. Plan, metin ve nihai üretimi bağımsız değerlendirir. Nihai medya gerekiyorsa doğrudan video/ses girişi şarttır; erişim yoksa BLOCKED. Başarısız inceleme sınır içinde üreticiyi aynı aşamaya döndürür. Her aşama için yeni kullanıcı GO yoktur.
- **Release**: yalnız controller gerçek video ölçümü ve bağımsız inceleme sonrası korunan `private/releases/<job>` içinde imzalı çıktı oluşturur; onaylı hedefe otomatik kopyalar. `release.json` HMAC ve dosya hash'leriyle doğrulanır. Üretici kendi JSON'una PASS yazarak bu imzayı alamaz. Drive'daki yerel kopyanın yayınlanması, Drive for desktop eşitlemesinin tamamlandığını kanıtlamaz.

Bu, genel amaçlı bir OS sandbox değildir. Ajan hesabının işletim sistemi, tarayıcı, harici ağ, başka sohbetler veya sağlayıcı hesaplarına sahip olduğu doğrudan yetkiler broker tarafından kendiliğinden kaldırılmaz. Kesin yetki ayrımı için üç hesabın gerçekten farklı, worker'ların yönetici olmaması, denetleyicinin özel dosyalarının erişilemez olması ve model istemcisinin kendi izin/bütçe sınırlarının etkin olması gerekir. Planın `extra_cost:0` olması gerçek sağlayıcı faturası kanıtı değildir. Başka hesabın credentials dosyasını paylaşma, worker'a owner oturumu veya ücretli API anahtarı verme. Tam korumalı modun dışındaki doğrudan native sohbetler için tüm kuralları mekanik olarak uyguluyor iddiası yoktur. Ayrı reviewer kimliği üreticinin kendi onayını engeller; reviewer'ın algısal değerlendirmesinin doğru olduğunu matematiksel olarak kanıtlamaz.

## Bir defalık kurulum

Python 3.11+, Git, FFmpeg ve FFprobe; ek paket/abonelik gerekmiyor. Yerel NTFS veya POSIX dosya sistemi gerekir; kontrol kökünü Google Drive, OneDrive ya da worker'ların yazabildiği bir klasöre koyma. Windows'ta owner hesabın dışında iki ayrı standart yerel kullanıcı oluştur ve mevcut istemci oturumlarını bu hesaplarda ayrı ayrı aç. POSIX'te kurulum root ile, yürütme owner adlı ayrı normal hesapla. Kurulum sadece mevcut commit'i kopyalar, hesap oluşturmaz, kimlik bilgisi istemez, mevcut repo/Drive dosyalarını değiştirmez. Kurulumun Windows ACL yolu henüz canlı Windows'ta test edilmiş değildir. Linux'ta üç gerçek kullanıcıyla offline uçtan uca test var.

Örnek Windows owner terminali (isimler yerel mevcut kullanıcı adları):

```powershell
python supervisor/isolation.py --root C:\GenStudioAuthority --producer-user GSProducer --reviewer-user GSReviewer
```

Çıkan üç komut yolu farklı hesaplarda kullanılmalıdır. Kurulum kökü mevcutsa üzerine yazılmaz. Güncelleme için yeni sürümü ayrı bir korunan köke kur, aktif işi kapat, sonra yeni kökten başlat. Python'un ve medya araçlarının worker/owner hesaplarında erişilebilir olduğunu doğrula.

Her worker kendi hesabında, önceden doğrulanmış yerel adaptör komutunu tanımlayan JSON dizi dosyasıyla çalışır. `worker.py` her göreve özel workspace açar; `request.json`, `inputs/`, `outputs/` hazırlar. Komut dizisindeki `{request}` ve `{workspace}` gerçek yollarla değiştirilir. Adaptör komutları agent metninden türetilmez. Worker'ların `library` alanı, mevcut repo kaynaklarının owner'ın tuttuğu salt okunur kopyasıdır.

Genel CLI üretici adaptör örneği (yerel Python ve adapter yolunu kendi kurulumuna göre değiştir):

```json
["python", "C:/GenStudioAuthority/library/supervisor/agent_adapter.py", "--request", "{request}", "generic", "--command-json", "C:/Users/GSProducer/cli.json"]
```

`cli.json` örneği: `["codex", "exec", "--sandbox", "workspace-write", "--skip-git-repo-check", "-"]`. Mevcut CLI, sandbox ve abonelik ayarları doğrulanmadan çalıştırma. CLI izinlerini otomatik devre dışı bırakma; hata varsa worker BLOCKED olur. Bu genel adaptör nihai medya reviewer'ı olarak çalışmaz.

Gemini CLI reviewer adaptör örneği:

```json
["python", "C:/GenStudioAuthority/library/supervisor/agent_adapter.py", "--request", "{request}", "gemini-review"]
```

Bu adaptör Google kişisel OAuth girişini arar, API/Vertex ortam değişkenlerini çocuğa vermez, ek kredi kullanımını `never` yapar, custom command `@{...}` ile gerçek dosyaları gönderir. Mevcut Google hesabının headless oturumda bu özelliği desteklediği, medya dosyalarını gerçekten aldığı ve ek kredi tüketmediği canlı doğrulanmadan üretime hazır sayılmaz. Hata/eksik yetenek durumunda başka ücretli yönteme geçmez. Genel sözleşmeye uygun başka gerçek multimodal reviewer da kullanılabilir. Kaynaklar: https://geminicli.com/docs/cli/custom-commands/ ; https://geminicli.com/docs/cli/headless/ ; https://geminicli.com/docs/resources/quota-and-pricing/ ; https://geminicli.com/docs/reference/configuration/ ; https://developers.openai.com/cookbook/examples/codex/build_iterative_repair_loops_with_codex .

Worker terminal örneği (her biri kendi hesabında, ayrı workspace ve adaptör):

```powershell
python C:\GenStudioAuthority\producer\worker.py --workspace C:\Users\GSProducer\GSWork --adapter C:\Users\GSProducer\adapter.json
python C:\GenStudioAuthority\reviewer\worker.py --workspace C:\Users\GSReviewer\GSWork --adapter C:\Users\GSReviewer\adapter.json
```

Owner, kullanıcının gerçekten onayladığı brief'i (örnek: `brief.example.json`, tür `route_project.py --list` ile doğrulanır) ve Drive'da yeni bir hedefi seçer. Mevcut proje üzerine yazılmaz. GO yalnız owner terminalinden geçer; worker'lar owner komutunu çağıramaz. Örnek:

```powershell
python C:\GenStudioAuthority\private\code\supervisor\controller.py --root C:\GenStudioAuthority run --brief C:\Users\Owner\brief.json --destination "G:\Drive'ım\GenStudio\Projects\YeniVideo" --message=-go
```

Owner terminalinde Ctrl+C işi kapatır; yetki başka göreve taşınmaz. `verify --destination ...` ile signed release doğrulanır. Eski hook'lu sohbetler bu komuta otomatik dönüşmez; gerçek istemci uyumluluğu ayrı kurulum/doğrulama konusudur.

## Testler ve sınırlar

```bash
python supervisor/test_supervisor.py
# Linux test hesapları daemon/nobody/www-data ve root test ortamı:
python supervisor/test_isolation.py
```

Testler gerçek HTTP, gerçek FFmpeg video/ses, sahte MP4, eski onay, yanlış rol, atlanan aşama, eksik kaynak, ücretli plan, hatalı tür, referans ve ses denetim eksikliği, imza ve dosya değişikliği kontrolünü içerir. Ayrı kullanıcı testi gerçek dosya erişim engellerini ve bütün iş akışını sınar; test adaptörünün yaratıcı incelemesi fixture'dır. Gerçek Codex/Claude/Antigravity/Kimi/Gemini oturumu, kullanıcıya ait Drive eşitlemesi veya sağlayıcı hesabı offline testlerden çıkarılamaz. Kontrol katmanı bunları başarı diye raporlamaz.
