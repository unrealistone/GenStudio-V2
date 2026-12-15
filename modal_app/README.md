# GenStudio Modal bulut entegrasyonu

Bilgisayarların kapalıyken CPU/GPU işi çalıştırmak için. **Varsayılan her zaman yerel çalışmadır**; mevcut araçlar değişmedi, bulut yalnız `tools/modal_job.py` ile açıkça istenir. Hiçbir ajana ya da MCP'ye bağımlı değildir: aynı komutu Claude, Codex, Antigravity ve Kimi çalıştırabilir.

## Parçalar

| Dosya | Görev |
|---|---|
| `tools/modal_job.py` | Tek komut satırı denetleyici: rota, maliyet, merkezi defter, gönderme, durum, kapatma. `modal` paketini yalnız bulut komutlarında yükler. |
| `modal_app/genstudio_cloud.py` | Modal uygulaması: `run_cpu` ve `run_gpu` (T4). İş bitince konteyner kapanır. |
| `modal_app/policy.json` | Fiyatlar, sınırlar, iş türü → kaynak tablosu. Tek doğruluk kaynağı. |
| `tests/test_modal.py` | Çevrimdışı testler (ağ, token, harcama yok). |

## Kurallar (policy.json)

- **CPU/GPU'yu iş türü belirler**, çağıran değil. GPU yalnız `gpu_probe` ve `script_gpu` için; `resource` alanıyla yükseltme reddedilir. `implemented:false` türler (blender_cycles, depth_map, whisper_*) çalışmaz.
- **Merkezi bütçe:** aylık yumuşak sınır 25 USD (kredi 30 USD), iş başına 0,50 USD, eşzamanlı GPU 1. Her işten önce en kötü durum maliyeti defterde rezerve edilir; sınırı aşacaksa **hiçbir şey başlatılmaz**. Settle edilmemiş rezervasyonlar tam değerle sayılır; defter yalnız fazla sayabilir, eksik sayamaz.
- **Maliyet kanıtı:** Üretim işleri (`ffmpeg`, `script_*`) yalnızca kullanıcının kendi terminalinde verdiği 31 günlük kanıtla başlar: `python tools/modal_job.py attest-cost` (TTY ve `ONAYLA` yazmak gerekir; `control/costs.cjs` ile aynı mantık). Ajan, MCP veya betik onay veremez. Kısa tanı işleri (`probe`, `gpu_probe`) kanıtsız çalışır. Kanıt defterde durduğu için Modal token'ı olan biri dosyayı doğrudan yazabilir; bu bariyer yanlışlıkla/otomatik kullanıma karşıdır, asıl zorlayıcı Modal panelindeki 0 USD Spend Limit'tir.
- **Proje bütçesi:** Proje klasöründe `modal_job.py submit` için `plan.json` içinde `paid_calls` kaydı gerekir (`provider:"modal"`, `operation`, `basis`, `estimated_cost`, `max_calls`); sayaç `cost_ledger.jsonl`'dedir (`control/stage-gate.cjs`).
- **Defter** Modal Volume'da (`genstudio-ledger`): her cihazdan okunur, bilgisayar açık olmak zorunda değil. Sürüm numarasıyla çakışma denetimi vardır.
- **Fiyatlar:** T4 0,000150 $/sn, CPU 0,0000131 $/çekirdek/sn, bellek 0,00000222 $/GiB/sn (https://modal.com/pricing, 2026-12-15). Kesintisiz kaynak fiyatı doğrulanamadığı için CPU/belleğe 3 kat güvenlik çarpanı, ayrıca 45 sn açılış payı ve 1,5 kat rezerv payı uygulanır; gerçek maliyet bunun altında kalır.

## Güvenli kapatma (katmanlı)

1. Fonksiyon `timeout` (CPU 1800 sn, GPU 300 sn) ve iş içi `max_seconds`; ikisi de aşılamaz.
2. `max_containers=1`, `min_containers=0`, `scaledown_window=2`: boşta bekleyen konteyner yok.
3. İş kendi süresini de aşarsa alt süreç öldürülür, sonuç `timeout` olur.
4. `kill-all`: yeni işleri engeller, çalışan çağrıları iptal eder (`terminate_containers`); `resume` yalnız kullanıcı kararıyla.
5. Süresi dolan rezervasyon kendiliğinden `expired` olur ve tam değerle sayılmaya devam eder.
6. Modal panelinde Spend Limit 0 USD (kullanıcı ayarladı): kredi dışı ücret platform tarafında da durdurulur.

## Kullanım (her ajan, normal terminal)

```bash
python tools/modal_job.py plan job.json        # harcamaz; rota + en kötü maliyet
python tools/modal_job.py submit job.json      # rezerve eder, bulutta başlatır
python tools/modal_job.py status <job_id>      # sonucu alır, defteri kapatır
python tools/modal_job.py reconcile            # biten işleri toplu settle eder
python tools/modal_job.py budget               # ay harcaması / kalan
python tools/modal_job.py kill-all             # acil durdurma
```

Cihaz başına bir kez Modal girişi gerekir: `pip install modal` ve `modal token set` (ya da `MODAL_TOKEN_ID`/`MODAL_TOKEN_SECRET` ortam değişkenleri; gizli, repoya yazılmaz).

İş tanımı örneği (`job.json`):

```json
{"kind": "ffmpeg", "max_seconds": 300,
 "args": ["-i", "in/ham.mp4", "-c:v", "libx264", "-crf", "20", "out/final.mp4"],
 "drive": {"pull": [{"from": "Projects/PROJE/ham", "to": "in"}],
           "push": [{"from": "out", "to": "Projects/PROJE/exports"}]}}
```

Çıktılar `out/` altına yazılır; sonuçta her dosyanın boyutu ve SHA-256'sı döner.

## MCP kullanan ajanlar için (boş çıktı sorunu)

Modal MCP'nin `modal_exec_python` / `modal_exec_bash` araçları **başarılı çağrıda stdout ve stderr'i döndürmüyor** (ölçüldü: `ok:true` ve süre dışında hiçbir şey gelmez; çıktı yalnız çağrı hata verirse görünür). Çözüm: MCP kipinde sonuç, `GS-RESULT` işaretiyle hata kanalından döner. Bu durumda MCP zarfındaki `ok=false` beklenen davranıştır ve komutun başarısız olduğu anlamına gelmez; işaretten sonraki JSON'daki `ok` alanına bakılır. Normal terminalde sonuç stdout'a yazılır. Kalıcı çözüm Modal MCP tarafında olmalıdır.

İlk kurulum (bir kez): dosyaları `modal-volume-url upload genstudio-code /boot.tgz` ile yükle, sonra `modal_job.main(["deploy"], mcp=True)` çalıştır; `deploy` denetleyiciyi `genstudio-code` birimine de yazar. Sonraki çağrılar için kısa yükleyici: `python tools/modal_job.py mcp-loader <komut>` (700 karakterden kısa) çıktısını `modal_exec_python` içine yapıştır.

## Merkezi geçit (cihaza kurulum yok)

Denetleyici, politika ve maliyet defteri Modal'daki `api` fonksiyonunda çalışır. Cihazda yalnız Modal erişimi (MCP veya token) yeterlidir; ek anahtar, `.env` kaydı veya kod kopyası gerekmez. Bilgisayarlar kapalıyken de iş bulutta sürer.

MCP ajanları için 4 satır (üretmek için: `python tools/modal_job.py mcp-remote budget`):

```python
import modal, json
r = modal.Function.from_name('genstudio-cloud', 'api').remote({'cmd': 'budget'})
raise SystemExit('GS-RESULT ' + json.dumps(r, ensure_ascii=False))
```

İzinli komutlar: `plan`, `submit`, `status`, `reconcile`, `budget`, `kill-all`. `attest-cost` ve `resume` geçitten açılmaz; yalnız kullanıcının kendi terminalinde çalışır. Maliyet kapıları (kanıt, tavan, GPU eşzamanlılığı, sabit yönlendirme) sunucu tarafında uygulanır.

## Google Drive

Hazır ama **canlı doğrulanmadı** (kimlik bilgisi yok). Bulut tarafı `rclone copy` kullanır: **silme, taşıma, sync yok**; yalnız `Projects/` ve `GenStudio/Projects/` altı; `..`, mutlak yol, sürücü harfi reddedilir; push sonrası `rclone check` ile doğrulama yapılır, doğrulanmayan çıktı "Drive'a yazıldı" sayılmaz. Etkinleştirmek için kullanıcının yapması gerekenler aşağıda.

### Kullanıcı tarafından yapılması gerekenler

0. **Maliyet kanıtı (ayda bir):** kendi terminalinde `python tools/modal_job.py attest-cost`. Üretim işleri bunsuz reddedilir.
1. **Drive yetkisi:** `rclone config` ile Google Drive uzak birimi oluştur (kapsam `drive`, kök klasör = `GenStudio` klasörünün kimliği), sonra Modal Secret `genstudio-drive` oluştur: `RCLONE_CONFIG_GDRIVE_TYPE=drive`, `..._CLIENT_ID`, `..._CLIENT_SECRET`, `..._TOKEN`, `..._ROOT_FOLDER_ID`, `..._SCOPE=drive`. Token'ı sohbete yazma.
2. **Yeniden dağıtım:** `GENSTUDIO_DEPLOY_DRIVE=1 python tools/modal_job.py deploy` (secret yokken bu değişkeni kullanma; fonksiyonlar açılmaz).
3. **Küçük deneme:** önce tek küçük dosyayla pull+push dene, `Projects/` altında test klasörü kullan.
4. **Modal panelinde** Spend Limit'in 0 USD kaldığını ayda bir kontrol et (yapıldı, korunmalı).
5. **Her cihazda** `modal token set` (token yoksa CLI çalışmaz; MCP yolu yedek olarak durur).
6. **Korunan dosyalar** (ayrı onay): bkz. oturum raporu; `control/` içinde Modal sağlayıcısı, maliyet kaydı ve oturum yetkisinin kesintiden sonra sürdürülmesi.

## Bilinen sınırlar

- Canlı doğrulananlar: dağıtım, CPU işi, T4 işi (Tesla T4, 15360 MiB), merkezi defter, kill switch, konteynerlerin kapanması. Doğrulanmayanlar: Drive pull/push, `script_*` ve `sync-code` (betikler `genstudio-code` birimine yüklenmeli), uzun render işleri.
- Konteyner iş bittikten sonra ölçülen ~45 sn daha görünür kalıyor (`scaledown_window=2` yine de); `boot_overhead_seconds=45` bu payı maliyete ekler.
- `script_gpu` görüntüsünde PyTorch/CUDA kütüphanesi yoktur; yalnız kendi başına çalışan betikler için.
- Defter çakışma denetimi iyimser kilittir: aynı anda iki cihaz yazarsa biri yeniden dener (en çok 3 kez).
- Takvim ayı UTC'ye göre sayılır; Modal'ın faturalama dönemi farklı başlıyorsa küçük kayma olabilir (yumuşak sınırın 5 USD payı bunu karşılar).
