# GenStudio çalışma katmanı

`RULES.md` kuralların kaynağıdır. `CLAUDE.md` ve `AGENTS.md`, `RULES.md` ile `control/entry-context.md`'den `node control/sync-rules.cjs --write` ile üretilir.

## Nasıl çalışır

Bu katman ajanı sonradan denetlemez; işi en baştan doğru kurar ve yalnız geri alınamaz hataları durdurur.

| Olay | Ne olur | Dosya |
|---|---|---|
| Kullanıcı mesajı | `-go` görevi başlatır (tek başına `go`, az önce konuşulan işi onaylar). Sonraki mesajlar aynı görevin devamıdır; `DUR`/`iptal` bitirir. `-repo` oturum boyunca kural/denetim dosyalarını açar. Alıntı ve kod bloğu komut sayılmaz. | `task.cjs` |
| `-go` anı | Video/ses/metin işinde `production_run.py prepare` ile çalışma klasörü ve `job.json` hazırlanır. Sistem işi parçalara ayırır, her parça için gerçek envanterden en uygun hazır araç/skill/playbook adaylarını bulur, geçmiş hatalardan dersleri ve AI Brain notlarını ekler; hepsi tek bir kısa özetle (≤6,5 KB) ajana verilir. Bağlam sıkışması veya devam etmede aynı özet yeniden verilir. | `brief.cjs`, `candidates.cjs` |
| Araç çağrısı | `-go`'dan önce yalnız okuma. `-go`'dan sonra her şey çalışır; yalnız kural/denetim dosyalarına `-repo` olmadan yazma, force push ve kök/ev/repo silme durdurulur. Kullanıcıya hiç soru sorulmaz. | `guard.cjs` |
| Araç sonucu | Bir adım hata verip sonra başka biçimde başarılı olursa sistem bunu ders olarak `knowledge/lessons.jsonl`'e yazar; sonraki işlerin özetine girer. | `lessons.cjs` |
| Yanıt sonu | Hiçbir zaman engellemez, tekrar yaptırmaz. Yeni dersler commit edilip push edilir. | `hook.cjs` |

Antigravity alt ajanları ayrı sohbet olarak açılır; ana görev, gönderilen istem üzerinden bir kez devredilir.

## Platformlar

`.claude/settings.json`, `.codex/hooks.json`, `.agents/hooks.json` (Antigravity) ve `control/adapters/kimi.config.toml` aynı `control/hook.cjs`'i çağırır.

## Diğer dosyalar

`production-task.cjs`, `creative-intent.cjs`, `request-contract.cjs`, `phase-contract.cjs`, `stage-gate.cjs`, `native-evidence.cjs` ve yardımcıları video işinin tanımı ve `managed/` sunucusu içindir; kanca yalnız `production-task.cjs`'in iş tanımı ve hazırlığını kullanır.

## Test

`npm test` — gerçek kanca süreçleriyle Claude Code, Codex ve Antigravity senaryoları, öğrenme ve video hattı testleri.
