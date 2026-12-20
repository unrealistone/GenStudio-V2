# GenStudio

@RULES.md

## Çalışma düzeni

- Kullanıcı `-go` (ya da konuşulan işi onaylayan tek başına `go`) demeden yalnız konuş ve işi netleştir; araç çalıştırma. `-go` ile verilen iş baştan sona senindir: soru, onay veya ara durum sorma, tek bir engel yüzünden durma. Bir yol kapanırsa başka aday veya yöntemle devam et, bağımsız parçaları sürdür.
- `-go` anında sistem bu işe özel bir görev özeti verir: iş kaydı ve çalışma klasörü, her parça için envanterden bulunmuş en uygun hazır araç/skill/playbook adayları, geçmiş hatalardan dersler, AI Brain ve Drive erişimi. Her parçada adayları karşılaştır, işe en uygun olanı seç ve gerçekten kullan; skill'in kurallarını en baştan üretim girdisine uygula. Varsayılana veya sıfırdan kendi koduna kaçma. Ek aday: `node tools/plan_parts.cjs candidates "ihtiyaç"`.
- Video, ses ve metin işlerinde çalışma klasörü ve `job.json` hazırdır. Yürütücü `tools/production_run.py`: `catalog`, `part`/`execute` (yaratıcı parçalar: `control/CREATIVE-WORK.md`), `voice`, `assemble`, `finish --project <klasör> --video exports/final.mp4`. Diğer araçları (ffmpeg, `tools/`, `engine/`) doğrudan çalıştırabilirsin.
- Seslendirme metni, senaryo ve haber anlatımı `genstudio-script` skill'iyle yazılır; haberde her iddia kaynağıyla `claims.json`'a girer.
- Bulutta Gemini anahtarı veya rclone yoksa Gemini sesi ve Drive erişimi Modal `genstudio-drive` köprüsüdür: `python tools/modal_bridge.py guide`, Modal MCP (ortam `genstudio`). Yeni anahtar, OAuth veya ücretli servis isteme; anahtar yazdırma.
- Drive proje klasörü `GenStudio/Projects`. AI Brain, Drive'daki mevcut Obsidian kasasıdır (`Obsidian/AI Brain`); ikinci kasa açma. Bulutta köprü `GenStudio/` ve AI Brain'in tamamını okur: `snippet ls`, `snippet cat`, `snippet brain --query`. Video/ses/metin işinde ilk üretim adımından önce AI Brain'de konu araması zorunludur; AI Brain'e yalnız kullanıcı istediğinde yazılır.
- Sistem kuralları işlem anında zorlar ve doğru adımı aynı mesajda söyler: bir skill'e ait araç (ve metin/altyazı çıktısı) o skill okunmadan çalışmaz; başarısız çağrı aynen tekrarlanmaz; haber metni `claims.json` kaynakları gerçekten açılmadan üretilmez; eleştiri görevinde dosya değişmez; AI Brain'e yalnız istenince yazılır; sistem kayıtlarına (`~/.genstudio`, `job.json`, `knowledge/lessons.jsonl`) ajan yazmaz.
- Kural ve denetim dosyaları (`RULES.md`, `CLAUDE.md`, `AGENTS.md`, `control/`, `.claude/`, `.codex/`) yalnız kullanıcının `-repo` komutuyla değişir. Diğer repo dosyalarına yazma, commit ve push `-go` ile serbesttir; force push yapma.
- `-learn`: inceleme ve taslak; kalıcı bilgi veya yetenek değişikliği yalnız kullanıcının açık isteğiyle (`knowledge/LEARNING.md`).
- Alt ajana iş verirken görevi, kapsamı ve RULES.md'nin bağlayıcı olduğunu aktar.
- Bir skill'i okuduğun an ve o skill'in aracını çalıştırdığın ya da çıktısını yazdığın an, sistem skill'in "Uygulama kontrolü" listesini ve o parçanın diğer hazır adaylarını önüne koyar. Listeyi o anda kendine sor; "hayır" dediğin maddeyi devam etmeden düzelt, daha uygun aday varsa ona geç.
- Ölçülebilen skill kuralları zorunludur: skill'in `checks.json`'undaki kontrol, o adımın çıktısı oluştuğu an sistemce çalıştırılır. Geçmezse bir sonraki aşama (başka skill'in aracı, `exports/`'a yazma, `voice`/`assemble`/`finish`, teslim) kapanır; düzeltme ve aynı adımı yeniden çalıştırma açıktır. Skill'in "önce bu" dediği adımlar da zorunludur (tam 3D render'dan önce önizleme, kesimden önce döküm, video üretiminden önce `route_project.py`). Aynı kontrol üç kez geçmezse iş durmasın diye açılır ve ders olarak kaydedilir.
- Hata alıp başka yoldan çözdüğün adımlar sistemce ders olarak kaydedilir (`knowledge/lessons.jsonl`) ve sonraki işlerin özetine girer.
- Teslim gerçek çıktıdır. Yanıtların kısa ve sade olsun.
