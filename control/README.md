# GenStudio çalışma katmanı

`RULES.md` kuralların kaynağıdır. `CLAUDE.md` ve `AGENTS.md`, `RULES.md` ile `control/entry-context.md`'den `node control/sync-rules.cjs --write` ile üretilir.

## Nasıl çalışır

Bu katman ajanı sonradan denetlemez: işi en baştan doğru kurar ve kuralları işlem anında zorlar.

| Olay | Ne olur | Dosya |
|---|---|---|
| Kullanıcı mesajı | `-go` görevi başlatır (tek başına `go`, az önce konuşulan işi onaylar). Ajan turunu bitirince (Stop) görev kapanır; sonraki `-go`'suz mesaj yalnız sohbettir, `... -go` aynı işi aynı klasörde sürdürür; `DUR`/`iptal` bitirir. `-repo` oturum boyunca kural/denetim dosyalarını açar. Alıntı ve kod bloğu komut sayılmaz. | `task.cjs` |
| `-go` anı | Video/ses/metin işinde `production_run.py prepare` ile çalışma klasörü ve `job.json` hazırlanır. Sistem işi parçalara ayırır, her parça için gerçek envanterden en uygun hazır araç/skill/playbook adaylarını bulur, geçmiş hatalardan dersleri ve AI Brain notlarını ekler; hepsi tek bir kısa özetle (≤6,5 KB) ajana verilir. Bağlam sıkışması veya devam etmede aynı özet yeniden verilir. | `brief.cjs`, `candidates.cjs` |
| Araç çağrısı | Kurallar işlem anında zorlanır; her ret doğru adımı söyler, iş durmaz, kullanıcıya soru sorulmaz. Madde 1: `-go`'dan önce yalnız okuma, kural/denetim dosyaları yalnız `-repo` ile. Madde 2: başka sohbete mesaj yalnız kullanıcının verdiği hedefe. Madde 3: eleştiri görevinde dosya değişmez. Madde 4: bir skill'in aracı ve metin/altyazı çıktısı o skill okunmadan çalışmaz. Madde 5: başarısız çağrı aynen tekrarlanmaz. Madde 6: haber metni `claims.json` kaynakları gerçekten açılmadan üretilmez. Madde 8: AI Brain'e yalnız istenince yazılır. Madde 9: sistem kayıtlarına ajan yazmaz; yürütücü, kontrol araçları, skill'ler, marka profilleri ve köprü `-repo` olmadan değişmez (ajan kendi çıktısının geçmesi gereken kontrolü gevşetemez). Video tesliminden önce zorunlu parçalar: marka AI Brain notları, konu araması, metin okunacakları, ifadeli seslendirme (`--style`), gerçek görüntü, motion, kinetik altyazı, müzik+SFX miksi. Force push ve kök/ev/repo silme yok. Aynı çağrı üçüncü kez reddedilirse geçer; yanlış bir kural işi kilitleyemez. | `guard.cjs` |
| Skill okunduğunda / aracı çalıştığında | O anda skill'in `## Uygulama kontrolü` listesi ve parçanın diğer hazır adayları ajanın önüne konur (her skill ve araç için görevde bir kez). Ajan kendini işi yaparken kontrol eder; sonradan denetim turu yok. Antigravity'de bir sonraki model çağrısında verilir. | `hook.cjs` |
| Skill adımı bittiğinde | Skill'in `checks.json`'undaki ölçülebilir kural kontrolü (`asset_gate.py`, `subtitle_check.py`, `script_check.py`, `cad_verify.py`…) çıktı oluştuğu an çalıştırılır. Geçmezse sonraki aşama kapanır, düzeltme açık kalır; geçince kendiliğinden açılır. Üçüncü başarısızlıkta iş durmasın diye açılır ve ders olur. `checks.json` ayrıca "önce bu" kurallarını taşır (`before` + `requires`): tam 3D render'dan önce önizleme, kesimden önce döküm, video üretiminden önce tür rotası. Kontrolü olan skill'ler: altyazı, görsel, ses, metin, video kalitesi, CAD, hareket tasarımı (`motion_check.py`), 3D, görüntü kurgusu, yönetmen. Yeni skill'e kontrol eklemek için o skill'in klasörüne `checks.json` koymak yeter. | `checks.cjs`, `guard.cjs` |
| Araç sonucu | Bir adım hata verip sonra başka biçimde başarılı olursa sistem bunu ders olarak `knowledge/lessons.jsonl`'e yazar; sonraki işlerin özetine girer. | `lessons.cjs` |
| Yanıt sonu | Hiçbir zaman engellemez, tekrar yaptırmaz. Yeni dersler commit edilip push edilir. | `hook.cjs` |

Antigravity alt ajanları ayrı sohbet olarak açılır; ana görev, gönderilen istem üzerinden bir kez devredilir.

## Platformlar

`.claude/settings.json`, `.codex/hooks.json`, `.agents/hooks.json` (Antigravity) ve `control/adapters/kimi.config.toml` aynı `control/hook.cjs`'i çağırır.

## Diğer dosyalar

`production-task.cjs`, `creative-intent.cjs`, `request-contract.cjs`, `phase-contract.cjs`, `stage-gate.cjs`, `native-evidence.cjs` ve yardımcıları video işinin tanımı ve `managed/` sunucusu içindir; kanca yalnız `production-task.cjs`'in iş tanımı ve hazırlığını kullanır.

## Test

`npm test` — gerçek kanca süreçleriyle Claude Code, Codex ve Antigravity senaryoları, öğrenme ve video hattı testleri.
