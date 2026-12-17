# GenStudio ortak kural denetimi

Tek genel kural kaynağı `RULES.md` dosyasıdır. 10 maddenin tam metni değiştirilmez. `CLAUDE.md` tam metni içe aktarır; `AGENTS.md` aynı metni içerir. Oturum başlangıcında tam kurallar yüklenir, her kullanıcı turunda kısa kural hatırlatması ve yetki durumu iletilir. Ajan her yanıt ve işlem öncesi kuralların tamamını kendi içinde kontrol eder. Dil modelinin anlamsal uyumu bir hook ile matematiksel olarak garanti edilemez.

## Kural makbuzu (madde 9 mekanizması)

Her yanıt, bitmeden önce 10 maddenin **her biri için** yazılı bir hüküm taşır; Stop hook'u (`hook.cjs` + `receipt.cjs`) bunu zorlar:

```
Kural kontrolü: 1✓ 2✓ 3✓ 4✓ 5✓ 6✓ 7✓ 8✓ 9✓ 10✓
Görev durumu: tamamlandı
```

- Madde numaraları `RULES.md` başlıklarından okunur; kural eklenirse makbuz da uzar.
- Eksik, tekrar eden veya bilinmeyen madde ya da makbuz satırının yokluğu yanıtı geri çevirir. Bir madde ✗ ise `İhlal: <hangi kural, nasıl>` satırı gerekir; ihlal gizlenemez, açıkça beyan edilir.
- Reddedilen yanıt görev yetkisini kapatmaz. Yeniden deneme oturum başına 3 ile sınırlıdır (sonsuz döngü yok); `stop_hook_active` ile makbuz atlanamaz.
- Kapsam: Claude ve Codex Stop hook'u. Antigravity ve Kimi'de Stop çıktısı bu biçimi zorlamaz (mevcut "Görev durumu" satırıyla aynı sınır).

**Sınır (dürüstçe):** Kapı yalnız makbuzun *biçimini* denetler. Hükümlerin doğru olduğunu bir hook kanıtlayamaz; bir dil modelinin anlamsal uyumu garanti edilemez. Makbuz, modeli her yanıtta 10 maddeyi tek tek geçmeye ve hükmünü kullanıcının göreceği yere yazmaya zorlar; yalan hükmü yakalayan mekanizma değildir. Nesnel olarak denetlenebilenler ayrıca kodla zorlanır: GO (madde 1), özel işlemler (8-9), ücretli çağrılar (madde 5: `tools/cost_guard.py`; `tools/tts_natural.py` Gemini çağrısından önce `require_no_extra_cost` ister, kaydı kullanıcı kendi terminalinde `node control/costs.cjs --confirm-gemini-tts` ile yapar), aşama kapısı (3-7).

## Kanıt defteri (tik kanıtla çelişemez)

Hook'lar her araç çağrısını ve sonucunu kendisi görür; `audit.cjs` bunu görev durumunda tutar. Makbuz kendi kendine beyan değil, bu defterle çapraz denetlenir:

- **Madde 4:** Kurulu skill/araçlar gerçekten taranmadan (SKILL.md veya playbook okunmadan ya da `tools/capabilities.cjs` çalışmadan) web araştırması **yapılamaz**; hook çağrıyı reddeder ve ne yapılacağını söyler.
- **Madde 6:** Web araştırması yapılan yanıtta kaynak bağlantısı yoksa yanıt geri döner.
- **Madde 7:** Çözülmemiş araç hatası varken "tamamlandı" yazan yanıt geri döner (aynı araç sonradan başarılı çalışırsa hata çözülmüş sayılır).
- Yanıt sorunu kendisi beyan ederse (`İhlal:` satırında ilgili madde numarasıyla) geçer. Yani çelişki yakalanır, dürüst beyan engellenmez.

- **Madde 3 ve 6 (kapsam):** İşe başlamadan önce `node tools/scope.cjs "<kullanıcının istediği iş>"` çalışmadan web araştırması, dosya yazma, komut ve alt ajan reddedilir. Düz okuma komutları ve bu komutun kendisi serbesttir.
- **Madde 5 (maliyet):** Maliyet korumasız her yapay zekâ SDK/API çağrısı (Gemini, OpenAI, ElevenLabs, Replicate, Anthropic) `stage-gate.cjs` tarafından durdurulur; korumalı betikler (`require_no_extra_cost`) geçer.
- **Madde 7 (sadelik):** 130 kelimeyi aşan veya teknik terim dolu yanıt geri döner (kod blokları ve makbuz satırları sayılmaz; teslim metni `Teslim:` ile başlarsa 4 kat). `İhlal: 7...` ile beyan edilirse geçer.
- **Madde 10 (platform) sınırı:** Kapsam, keşif, makbuz ve sadelik kapıları Claude ve Codex için çalışır. Antigravity ve Kimi'de aynı Stop/PreToolUse yüzeyi doğrulanmadığı için bu kapılar kapalıdır; temel -go, özel işlem ve maliyet kapıları dört platformda geçerlidir.

**Hâlâ kodla ölçülemeyenler:** "konu üzerinde gerçekten anlaştık mı", çıktının kalitesi, makbuzdaki geri kalan hükümlerin doğruluğu. Bunun için başka model çalıştıran `type: "prompt"/"agent"` Stop hook'u var, ancak resmî belge bu hook'ların kota/maliyetini söylemiyor; madde 5 gereği maliyet doğrulanmadan varsayılan açılmadı.

## Görev boyunca tek seferlik repo düzenleme izni

Eskiden `control/` dosyalarına her yazış, her repo dosyası ekleme/silme ve her push ayrı onay penceresi açıyordu. Şimdi görevdeki ilk uygun çağrıda **tek** pencere çıkar ve kapsamı düz Türkçe yazar (`GRANT_REASON`, `tool-policy.cjs`). Çağrı onaylanıp gerçekten çalışırsa (PostToolUse aynı `tool_use_id` ile gelir) görev boyunca şunlar için bir daha sorulmaz:

- Repo **içindeki her dosya**: ekleme, silme, taşıma, düzenleme. Kural metinleri (`RULES.md`, `CLAUDE.md`, `AGENTS.md`), hook ve ajan ayarları (`.claude`, `.codex`), `control/`, `.github`, kalıcı bilgi (brands, playbooks, knowledge, skill) dahil.
- Commit ve yalnız `git push [-u] origin <çalışma dalı>` biçimindeki push (zincirleme, force, refspec yok; `main`/`master` hariç).

**Repo dışı, yine ayrı onay ister:** AI Brain kasası, ev dizinindeki ajan ayarları ve oturum durumu, başka dal ve force push, gizli dosyalar, ücretli işlem (madde 5), başka sohbete mesaj (madde 2). Öğrenme incelemesi modunda izin geçerli değildir (madde 8). İzin görev tamamlanınca veya iptal edilince kapanır, yeni göreve taşınmaz. Reddedilen veya hiç çalışmayan çağrı izni açmaz.

**Bilinen sınır:** Bu izinle hook kodu, `policy.json` ve kural metinleri görev içinde değişebilir; yani görev içinde denetimi değiştirmek mümkündür. Kullanıcı bunu bilerek verir. Kural veya `policy.json` değişince eski görev yetkisi zaten düşer (parmak izi), bir sonraki görev yeni -go ister. Claude'un kendi platform izin pencereleri ayrı bir sistemdir; GenStudio onları kapatamaz.

## Yetki ve normal çalışma

- Kullanıcıyla görev netleşmeden ve GO/-go gelmeden işlem yapılmaz. GO/-go anlaşılan görevi, normal araştırmayı, araç kullanımını ve alt görevleri yetkilendirir. Teknik araç etiketi gerekmez. Normal araç, skill, MCP, üretim motoru, kodlama yöntemi veya model değişimi yeni izin değildir.
- Görev sürerken ara mesajlar ve alt görev içi koordinasyon aynı yetkiyi kullanır. Yeni görev için yeni GO/-go gerekir. Ana görev tamamlandığında, açıkça iptal edildiğinde veya oturum kapandığında ona bağlı yetkiler sona erer.
- Açık kalıcı kayıt, korunan kural/denetim dosyası değişikliği, başka sohbete iletişim, uzak depoya gönderim veya doğrulanmamış özel çağrılar tek çağrılık açık onay ister. Normal, doğrulanmış Antigravity yerel çağrısında sandbox erişimini native platform denetler; GenStudio aynı işlem için ikinci onay üretmez. Diğer platformların mevcut denetimleri korunur. Onay yeni bir genel yetki oluşturmaz. Eksik GO ve geçersiz çağrılar yürütülmez.
- Ek ücret yasağı aynen geçerlidir. Mevcut aboneliğe dahil üretim aracı için GenStudio ayrıca abonelik sertifikası, araç kaydı veya şema önbelleği istemez. Ajan gerçek maliyeti doğrular; ek ücretli yöntemi kullanmaz. Doğrudan API betiklerinin maliyet korumaları ve platform limitleri değiştirilmemiştir.
- GenStudio normal çağrılar için platform izinlerini atlamaz; Claude'un kendi izin ve yönetilen güvenlik ayarları, Codex sandbox/izinleri, Antigravity yerel erişim ve Kimi izinleri ayrıca geçerlidir. Platformun sunduğu araç kimliği maliyet, güvenilirlik veya gizli yan etki garantisi değildir. Kaynağı açıkça doğrulanmamış araçlarda özel onay korunur.
- Açık yazma hedefleri ve açık özel etkiler denetlenir; yalnız bir dosya adını okumak yazma sayılmaz. Çalışma dizini belirsizliği ayrı bir düzeltilebilir durumdur: korunan dizinden çalıştırılan opak üretim komutu onay penceresi açmaz, görev klasöründen yeniden denemesi için ajana hata döndürür. Açıkça korunan hedefe yazma hâlâ özel onay ister. Yalnız sözcük eşleşmesine dayanan, gerçek yazma hedefi ayrıştırılamamış bileşik/inline komutlar da varsayımsal kullanıcı onayına gönderilmez; ajan normal çağrıyı açık giriş/çıkışlarla yeniden düzenler veya gerçek özel hedefi açıkça belirtir. Bu davranış dört platformda ve devredilen görevlerde ortaktır. Kabuk analizi OS sandbox değildir ve keyfi kodun gizli yan etkilerini garanti etmez. Kurulu araç envanteri isteğe bağlı yardımcıdır, hook otomatik taramaz.

## Sorumluluklar

- `task-state.cjs`: GO, görev yaşam döngüsü, alt görev ve tur bağı; araç isimlerini veya platform onay çıktısını değerlendirmez.
- `tool-policy.cjs`: yetkili çağrının görünür etkileri; özel onay veya normal çalışma kararı.
- `shell-policy.cjs`, `bash-effects.cjs`, `powershell-effects.cjs`, `targets.cjs`, `native-effects.cjs`: etki ve hedef analizi. Kabuk çözümleyicileri sınırlı statik analizdir, gerçek sandbox değildir.
- `platform-protocol.cjs`: native olay biçimi ve kararın hangi onay mekanizmasına iletileceği.
- `core.cjs`: tek karar giriş noktası. `hook.cjs`: oturum kaydı, aktarım ve platforma yanıt.
- `RULES.md` bağlayıcı kaynak, `control/entry-context.md` ortak başlangıç bağlamı; `AGENTS.md` ve `CLAUDE.md` bunlardan üretilir. Özetin ayrı onaylı metni/hash kontrolü korunur.
- Üç platformun aktif hook yapılandırması kendi proje kökündedir; ikinci şablon kopyası tutulmaz. Kimi cihaz kurulumu için ayrı şablon gerekir.

## Platform adaptörleri

Claude, Codex ve Kimi kendi alt ajan mekanizmalarını kullanır. Alt görev ana görevden türetilir; ayrı GO istenmez. Claude ve Codex SubagentStart üzerinden ortak kuralları alt ajan bağlamına ekleyebilir. Kimi SubagentStart gözlemseldir, bu olaydan bağlam enjeksiyonu garanti edilmez; ana ajan devrettiği işi ve tüm kuralları açıkça aktarır. Kimi hook çalıştırma hataları fail-open olabilir. Native kapsam ve sınırlamalar canlı oturumda ayrıca doğrulanır.

Antigravity adaptörü hem kullanıcının gerçek oturumunda gözlenen tekli `{TypeName, Role, Prompt}` çağrısını hem de resmi belgelerdeki `{Subagents:[...]}` biçimini destekler. Yalnız Prompt alanına ana görevle bağlı tek kullanımlık aktarım bilgisi eklenir; diğer araç parametreleri native sağlayıcıya bırakılır. Başlangıçta aktarım bilgisi doğrulanır; sonrasında alt sohbet kimliği ana göreve bağlıdır. Aynı görevdeki sonraki mesajlar ilk Prompt ile birebir eşleşmek zorunda değildir. Başka sohbetlere genel izin verilmez. Ana görevin kapanması alt görevleri de kapatır. Belgelenmiş inherit, branch ve share çalışma alanı seçenekleri desteklenir; Git'in aynı ortak metadata dizinine bağlı worktree'ler ayrı yetki deposu oluşturmaz. Bağımsız klonlar ayrı kalır. Native istemcinin aktarım metnini nasıl ilettiği gerçek oturumda doğrulanmalıdır.

## Tek yerel çalışma alanı

Windows'ta mevcut `C:\Repos\GenStudio` klasörünü Claude, Codex, Antigravity ve Kimi'de yerel çalışma alanı olarak aç. GitHub'dan her ajan için yeni scratch klonu oluşturma. Önceki scratch kopyalarında yerel çalışma bulunabilir; bunları otomatik silme, üzerine yazma veya taşıma. Aynı fiziksel klasör kullanıldığında tek `git pull --ff-only origin main` yeterlidir. Platform oturumu başka kökte açılırsa orada farklı sürüm çalışabilir. Kimi cihaz düzeyindeki hook yapılandırmasının yolu da aynı yerel kökü göstermelidir. Bu repo değişikliği kullanıcının cihazındaki uygulama ayarlarını kendiliğinden değiştirmez.

## Kurulum ve doğrulama

- `.claude/settings.json`, `.codex/hooks.json`, `.agents/hooks.json` proje kökündeki adaptör bağlantılarıdır. Kimi'nin bağlantı şablonu `control/adapters/kimi.config.toml` dosyasındadır; cihazdaki yapılandırma kullanıcı tarafından doğrulanır. Native güven onayı gerekebilir.
- `node control/sync-rules.cjs` iki giriş dosyasının ortak kaynakla ve özetin kurallarla eşleşmesini; `node control/test.cjs` model veya ağ çağrısı olmadan karar mantığını ve örnek hook olaylarını sınar. İkinci komut gerçek Node alt süreçleri ve geçici oturum dosyaları kullanır. Bunlar gerçek uygulama oturumu veya üretim kalitesi testi değildir.
- Canlı uygulamada GO olmadan normal işlem engeli, GO sonrası normal çalışma, tekli/toplu/izole alt görev, aynı görev içi mesajlaşma, onay gereken özel işlem ve ana görevin iptalinden sonra yetkinin kapanması ayrı doğrulanmalıdır. Gerçek hesap ayarları ve abonelik maliyeti bu testlerden çıkarılamaz.
- Kurallar/denetim değiştiğinde eski oturum yetkisi yeniden kullanılamaz; güncel kökten yeni oturum açılır. Kural metnini otomatik değiştirme yoktur. Kural özetinin hash ve 2000 UTF-8 bayt sınırı kontrolü korunur.

Resmî kaynaklar: https://antigravity.google/docs/hooks/ ; https://antigravity.google/docs/subagents/ ; https://code.claude.com/docs/en/hooks ; https://learn.chatgpt.com/docs/hooks ; https://moonshotai.github.io/kimi-code/en/customization/hooks .

### Görev yetkisi ve özel etkilerin ayrımı

Normal görev içinde sıradan yeni repo dosyaları oluşturmak, mevcut dosyaları düzenlemek ve platformun oturuma bağlı arka plan işlerini kullanmak için ikinci GO veya GenStudio onayı gerekmez. Korunan/kalıcı hedefler, repo dosyası silme/taşıma ve uzak depoya gönderim ayrı kalır. Gerçek özel işlem native tek çağrılık onayına gider; GO bunu otomatik onaylamaz ve normal ara soru nedeniyle görev yetkisi düşmez. Belirsiz veya platform dışına koparılan süreç için kullanıcıdan tahmini onay istemek yerine ajan çağrısını düzeltir. Claude Bash uzun işler için `run_in_background: true` kullanır, kabukta `&`/nohup ile koparmaz. Platformun kendi izinlerini GenStudio geçersiz kılamaz.

Aynı oturum kimliği ve kural özetiyle açık kalan görevin açık `resume` olayı uzun çalışmadan sonra da yetkiyi korur. Belirsiz `startup` için 30 dakikalık sınır, tamamlanma, iptal, oturum kapanışı ve kural değişimi kontrolleri korunur.

### Doğrulanmış sonuç ve normal sohbetten teslim

Dört adaptör mevcut doğal dil/GO akışını korur. PreToolUse üretim girişimini kaydeder; başarı olarak saymaz. PostToolUse yalnız native başarılı sonuçtan doğrulama kanıtı toplar. Stop, gözlenen video üretiminde gerçek dosya ve güncel proje denetim kayıtlarını bağımsız olarak kontrol eder. Kayıt eksikse aynı görevde otomatik devam kararı üretir; aynı sorunun sonsuz tekrarına izin vermez. Sonuç başarısızsa yerel oturumda failed-*.json kaydı oluşturulur. Kimi ve Antigravity'nin son devam/uyarı davranışı platforma bağlıdır. Gerçek dosya, kayıt ve hash denetimi yaratıcı kalitenin veya modelin gerçekten izleyip dinlediğinin garantisi değildir; bağımsız inceleme gereklidir. Desteklenmeyen native/hosted araçlar ve hook'un platformda çalışmaması için tam güvence yoktur. Kimi'nin cihaz düzeyindeki mevcut şablonu güncellenmelidir. Test: npm run test:media-control (FFmpeg/FFprobe gerekir); npm test mevcut genel kural testlerini çalıştırır. Windows istemci oturumları ayrıca doğrulanmalıdır.

## -uzun komutu

Kullanıcı mesajında tek başına `-uzun` yazarsa o mesajın yanıtında kelime sınırı kalkar. Sonraki mesajda yoksa sınır geri gelir. "uzun" kelimesi tek başına bunu açmaz.

## İzin ekranı yok (2026-12-17 kararı)

Claude Code oturumunda GenStudio hiçbir koşulda izin ekranı (widget) açmaz.
- Repo içi her iş (kural dosyaları, hook ayarı, control/, skill, bilgi): görev (-go) boyunca sormadan serbest.
- Repo dışı özel işlem (ev klasörü ayarları, AI Brain, doğrulanmamış araç, force push, main dalına push): çağrı yapılmaz, ajan sohbette sorar. Kullanıcı mesajına tek başına `-onay` yazarsa o mesajdaki çağrılar geçer; sonraki mesajda yine kapanır.
- Komutta değişken ($P) veya * yüzünden doğrulanamayan silme/yazma: ajan tam yol yazıp yeniden dener, kullanıcıya sorulmaz.
- Antigravity, Codex ve Kimi tarafı değişmedi; orada platformun kendi onayı sürer.

## Kilitler: -repo ve itiraf kontrolü
- Kural dosyaları (RULES.md, CLAUDE.md, AGENTS.md), .claude/settings.json, tools/cost_guard.py ve control/ içindeki her şeye yazma, kullanıcı o görevde mesajına tek başına `-repo` yazmadıkça yapılmaz. Görev onayı (-go) bu kapıyı açmaz. Yeni görevde kapı yine kapanır.
- Yanıtta kendi ihlalini itiraf eden bir cümle varken makbuzda hiç ✗ olamaz; Stop kancası yanıtı geri çevirir.
- Sınır: kapı Write/Edit türü yazmaları kapsar. Kabuk komutlarıyla yazma şimdilik yalnız mevcut kabuk denetimine bağlıdır.
