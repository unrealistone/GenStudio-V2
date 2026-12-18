# GenStudio ortak çalışma denetimi

`RULES.md` tek genel kural kaynağıdır. `CLAUDE.md` ve `AGENTS.md` ortak giriş dosyalarıdır; `control/sync-rules.cjs` eşleşmelerini ve 2000 UTF-8 baytlık kısa hatırlatmayı doğrular. Video türü, marka, yöntem ve öğrenme kayıtları mevcut uzmanlık katmanlarında tutulur.

## Çalışma sırası

1. Gerçek kullanıcı olayı -> açık istek ve `-go` -> görev kaydı. Kullanıcı isteği yoksa çıplak GO yeni görev açmaz. Ajanın yazdığı kapsam veya çıktı durumu yetki oluşturmaz.
2. Yetkili görev başında otomatik yerel araç/skill envanteri. Var olan aracı ve yöntemi kullan; platform erişimi ve uygunluğu gerçek işlemle doğrulanır.
3. Ortak işlem politikası -> normal işlem / korunan repo / gerçek özel işlem / doğrulanamayan işlem. Normal araç çağrısı ikinci GenStudio onayı istemez. Kullanıcı `-repo` verdiğinde oturumluk bakım yetkisi korunur. Korunan repo hedeflerine, silme/taşıma ve aynı reponun çalışma dalına veya main dalına zorlamasız push işlemlerine bu izin olmadan başlanmaz. Repo dışı gerçek özel işlem için bildirilen aynı hedef ve girdilere bir kez `-onay`; farklı çağrıya aktarılmaz. Alt ajan ve öğrenme incelemesi ek yetki üretemez.
4. Üretim aşamaları -> `plan.json`, ilgili öğrenme seçimi, `claims.json`, maliyet ve üretim kapıları. Başarılı kaynak araç sonuçları kayıt edilir; kaynak gereken iddialarda gözlenen adresler kullanılır. Modelin kendi yazdığı tik, maliyet tahmini veya kapsam cümlesi bağımsız kanıt değildir. Gerçek ücretli servis korumaları (`cost_guard.py`, `modal_job.py`) ayrıca geçerlidir.
5. Teslim -> gerçek araç sonucu, çıktı dosyası, ilgili güncel üretim ve kalite kayıtları. Başarısız veya doğrulanmamış sonuç tamamlanmış kabul edilmez. Aynı sorun tekrarlandığında otomatik tekrar sınırlanır; açık görev yetkisi korunur. Kullanıcıya kural makbuzu/tik listesi gösterilmez. `-uzun` yalnız o yanıtın uzunluk sınırını kaldırır.

## Kodun katmanları

| Katman | Dosya | Sorumluluk |
|---|---|---|
| Adaptör | `hook.cjs`, `platform-protocol.cjs` | Native olayı ortak biçime getir, sonucu platforma ilet. Native izinlerini değiştirme. |
| Oturum işlemi | `session-lock.cjs` | Eşzamanlı hook süreçlerini aynı oturum için sıralar; tek kullanımlık iznin iki kez tüketilmesini önler. |
| Görev | `task-state.cjs`, `request-contract.cjs`, `delegation.cjs` | Gerçek kullanıcı isteği, komut ayrıştırma, görev yaşam döngüsü, alt görev bağlantısı. |
| Yetki | `core.cjs`, `approval.cjs`, `tool-policy.cjs`, `targets.cjs` | Ortak yetki ve görülen işlem hedefi kararı. Bash/PowerShell ayrıştırıcıları aynı hedef politikasını kullanır. |
| Üretim ve kanıt | `audit.cjs`, `stage-gate.cjs`, `native-evidence.cjs` | Başarılı native sonuçları, üretim ön koşulları ve gerçek medya teslimini denetler. |
| Öğrenme ve araçlar | `tools/learning.cjs`, `tools/capabilities.cjs` | Mevcut onaylı kayıtları ve yerel yetenekleri kullanır. |

Durum kullanıcı HOME dizininde `.genstudio/sessions` altında oturuma özel tutulur. Atomik dosya değişimi ve oturum kilidi kullanılır; görevin sahibi olmayan alt görev kendi yetkisini genişletemez. `DUR`/iptal ve gerçek oturum kapanışı yetkiyi kapatır. Aynı açık oturumun doğrulanmış resume olayı normal görevde tekrar GO istemez. Yeni görev eski alt görevleri ve tur bağlarını devralmaz. Kural/denetim sürümü değişiminde eski şema geçersiz sayılır; yeni şemada açık bakım görevi kendi oturumunda devam edebilir.

## Kurulum ve test

- `.claude/settings.json`, `.codex/hooks.json`, `.agents/hooks.json` proje adaptörleridir. Kimi için `control/adapters/kimi.config.toml` cihaz yapılandırmasına uygulanır. Windows'ta mevcut `C:\Repos\GenStudio` kökü ortak kullanılabilir. Kullanıcının mevcut yerel değişiklikleri otomatik silinmez veya taşınmaz.
- `npm test`: giriş dosyaları, genel politika ve gerçek Node hook alt süreçleri, görev sözleşmesi, öğrenme ve ortak runtime regresyonları. `npm run test:media-control`: gerçek FFmpeg/FFprobe medya kontrolleri.
- Testler model, GPU, bulut veya ücretli API çağırmaz. Native uygulama oturumlarında hook kurulumu, platformun güven politikası, izin ekranı, hesap kotası ve gerçek iş akışı ayrıca doğrulanır.

**Denetim sınırı:** Bu repo içi hook sistemi bir OS sandbox veya bağımsız güvenlik sınırı değildir. Ajanın doğrudan çalıştırdığı opak kodun bütün etkileri ya da serbest doğal dilin tüm anlamı gözlenemez. Kaynak adresi eşleşmesi iddianın doğru olduğunu kanıtlamaz; gerçek kaynak içeriği ve yaratıcı kalite ayrıca değerlendirilir. GenStudio yeni bir denetçi model çalıştırmaz ve platformun zorunlu güvenlik izinlerini geçersiz kılmaz. Kurulum/doğrulama yapılmamış platform için tam uygulama iddiasında bulunulmaz.

Resmî adaptör belgeleri: https://code.claude.com/docs/en/hooks ; https://learn.chatgpt.com/docs/hooks ; https://antigravity.google/docs/hooks/ ; https://moonshotai.github.io/kimi-code/en/customization/hooks .

## Tam video görev sözleşmesi

`production-task.cjs` açık video brief'inin format, süre, ses, kaynak ve teslim hedefini görev kaydına bağlar. `production_run.py` gerçek hazırlık ve deterministik üretim adımlarını yürütür. İlk metinden önce mevcut anlatım bağlamı okunur; tam video görevinde taslak teslim değildir. Aynı işin düzeltmeleri görevi sıfırlamaz. Eleştiri isteği veya yeni yetkisiz konu önceki işi üretime zorlamaz. Gerçek bitmiş dosya, mevcut kalite kapıları ve istenen Drive geri okuması tamamlanmadan görev kapatılamaz. Doğal dilin tüm anlamını ya da yaratıcı kaliteyi regex veya dosya kaydı ispatlamaz; bu mekanizma çıktı sözleşmesi ve erişim kontrolüdür. `production-test.cjs` konuşma akışını gerçek hook süreçleriyle, `production_run_test.py` gerçek FFmpeg dosyalarıyla (sentetik test sahneleri; sağlayıcıya çağrı yok) sınar. Canlı Claude/Google Drive/Gemini ortamı ayrı doğrulanır.
