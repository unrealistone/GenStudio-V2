# GenStudio çalışma katmanı

Normal sohbet isteği → işe özel proje formu → onay → uzmanlık planı → üretim → teslim.

`form-schema.cjs` tek form ve fiyat yetkisi şemasıdır. Native oturumun ajanı konuya özel içerik odağını, görsel yaklaşımı ve eksik yaratıcı soruları geçici JSON önerisine yazar. Hook öneriyi doğrular ve formu oluşturur; yetki alanları öneriden gelmez. Önceden belirlenmiş tercihler bir özet grubunda düzenlenebilir. SAHİ alt kanalları seçilebilir, ses profili seçilen seslendirme yöntemine göre görünür. Ek ücret için tek proje tavanı vardır; izinli sağlayıcılar seçim ve açık kullanıcı kısıtlarından türetilir. İzole CLI veya öneri oluşturamayan istemciler için konu temelli aynı şema kullanılabilir.

Formun HTML alanları doğrudan oluşturulur; JavaScript çalışmayan yerel önizleyicilerde de görünür. Yerel bağlantı `project-form-server.cjs` tarafından en fazla 20 dakika sunulur. **Formu onayla** düğmesi standart HTML gönderimiyle de çalışır. Çıkan onay metnini aynı sohbete gönder. Form kimliği aynı oturumda yalnız bir defa kullanılabilir. Durum soruları form kimliğini veya proje konusunu değiştirmez.

## Uzun üretim akışı

- `task.cjs` kullanıcı gönderimini doğrular, görev kapsamını kaydeder. Repo düzenleme izni yalnız ilgili onaylı iş için geçerlidir.
- `roadmap.cjs` uzmanlık kataloglarını, yetenek adaylarını, bağımlılık grafiğini, gerekli teslim işlemlerini ve planlanan maliyet tavanını doğrular. Native ajan `roadmap-proposal.json` önerisini yazıp `node tools/roadmap.cjs propose <yol>` çağırır. Hook kilidi proje klasöründe üretir. Bu çağrı bir kullanıcı onay komutu değildir. İzole managed oturumu aynı sözleşmeyi `gs_plan` ile kullanır.
- `production_run.py` ve `work_units.py` iş parçasının mevcut kayıtlı motorunu seçer. `roadmap_guard.py` onaylı formu, planlanan operatörü, çıktı yolunu ve bağımlılık dosyalarını karşılaştırır. Yaratıcı derleyici de seçilen artefakt ve operatörü üretim öncesinde kontrol eder. Mevcut ses, hareket, sahne, altyazı ve teslim araçları korunur.
- Ücretli sağlayıcılar formdan gelir. Sıfır bütçeli Gemini çağrısı yalnız ayrı `GEMINI_FREE_API_KEY` ile çalışır; eski ücretli anahtara veya ücretli köprüye otomatik geçmez. Planlanan maliyet sınırının gerçek fatura tutarını garanti edebilmesi için sağlayıcı tarafından sunulan maliyet/harcama kontrolü ayrıca gereklidir.
- Native hook'lar yalnız kendilerine ulaşan çağrıları karara bağlayabilir. İzole managed transport dışındaki araçlar işletim sistemi düzeyinde izole değildir. Mevcut teknik kontroller bağımsız çalışır; yaratıcı kabul açıklamalarının kendisi ölçüm kanıtı değildir.

## Platformlar

`.claude/settings.json`, `.codex/hooks.json`, `.agents/hooks.json` ve Kimi adapteri aynı hook'u çağırır. `managed/` ayrı izole çalıştırma seçeneğidir. Form, plan ve üretim sözleşmeleri ortaktır; gerçek platform oturumlarında arayüz ve hook olaylarının erişilebilirliği ayrıca doğrulanmalıdır.

`RULES.md` ve `entry-context.md` ortak talimatların kaynağıdır. `node control/sync-rules.cjs --write` AGENTS ve CLAUDE talimatlarını günceller.


## Kullanıcı onayları
Claude Desktop'ta tek parça inline `mcp__visualize__show_widget` kullanılır. Widget girdisi ortak şemadan oluşturulur; `PreToolUse` desteklendiğinde girdiyi aynı kodla yeniden oluşturur. Ajan form kodunu tasarlamaz. Widget'ın çağrı sonucu onay değildir; gerçek kullanıcı mesajının form kimliği, şema özeti ve seçimleri doğrulanır. Desktop sürümü mesajı yalnız yazı alanına aktarırsa kullanıcı gönderir. Claude'da AskUserQuestion menüsü ve otomatik harici sayfa açılması kullanılmaz. Codex ve Antigravity'nin mevcut yerleşik seçim adapterleri korunur. Yerleşik araç yanıtı çağrı kimliği, form sürümü ve kullanıcı seçimiyle eşleştirilir. Boş/bilinmeyen yanıt yetki oluşturmaz. Kullanıcı isterse metinle açık onay veya eski HTML form kullanılabilir. Desteklenmeyen istemcide düz metin form gösterilmiş sayılmaz. Form onayı yalnız planlama açar. Yürütücü planı kullanıcıya sunar ve yalnız ikinci, gerçek kullanıcı onayı sonrası üretim kilidini oluşturur. Plan değişikliği de tekrar onaya sunulur. Yerel HTML form, yalnız eski entegrasyonların isteğe bağlı uyumluluk yoludur.
