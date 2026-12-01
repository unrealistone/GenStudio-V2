---
name: genstudio-3d
description: >-
  GenStudio 3D production skill (standalone tool module). Decides when 3D is
  genuinely justified, routes between fast GPU WebCodecs (Three.js) and
  high-realism Blender CLI (Cycles/EEVEE), uses free CC0 assets without MCP or
  ComfyUI/Stable Diffusion, and verifies output visually before delivery.
---

# GenStudio 3D Üretim Yeteneği

3D, GenStudio'nun tamamını belirleyen bir sistem değil; yalnızca gerektiğinde devreye alınan bağımsız bir üretim aracıdır. Genel ajan kuralları (`RULES.md` / `AGENTS.md`) ve aktif marka profili (`brands/<marka>/BRAND.md`) her zaman önceliklidir.

## 1. 3D Kullanım Karar Ölçütü (Örneksiz Genel İlke)

Bir sahnede 3D kullanmadan önce şu 3 ölçütü doğrula:
1. **İhtiyaç testi:** Anlatım gerçekten 3. boyut, derinlik, bakış açısı değişimi veya uzamsal ilişki gerektiriyorsa 3D seçilir. Aynı etki 2D grafik veya hazır/arşiv görüntüyle daha hızlı ve temiz verilebiliyorsa 3D açılmaz.
2. **Değer / maliyet testi:** 3D üretimin gerektirdiği toplam bekleme süresi ve model limiti, izleyicinin açıkça fark edeceği bir anlatım veya kalite artışı sağlıyorsa kullanılır. Fark edilmeyecek geçici ara görüntüler için 3D üretilmez.
3. **Kullanıcı tercihi önceliği:** Kullanıcı baştan 3D konsept veya belirli sahnelerde 3D isterse bu ölçütler kullanıcının talebini kısıtlamaz; yalnızca gereksiz süre/limit harcanmasını önler.

## 2. Motor Seçimi (İki Araçlı Yapı)

Ek ücretli servis, MCP, ComfyUI veya Stable Diffusion kullanılmaz.

| İhtiyaç | Seçilecek Motor | Ne Zaman Tercih Edilir? |
|---|---|---|
| **Hızlı 3D (varsayılan)** | **Three.js + `tools/render_webcodecs.mjs`** | Temiz 3D anlatım, stilize/editoryal sahneler, hızlı iterasyon ve GPU donanım hızında (`120–180 FPS`) video çıktısı gerektiğinde. |
| **Yüksek gerçekçilik / vitrin** | **Blender CLI (`blender -b -P`) — Cycles (OptiX) veya EEVEE** | Fiziksel ışık, gölge, materyal ve fotogerçekçi ağırlığın sahnenin ana taşıyıcısı olduğu kilit sahnelerde. |

## 3. Hızlı 3D Akışı (`Three.js + WebCodecs GPU`)

- Sahne HTML dosyası `window.__gsReady` (Promise) ve `window.__gsSeek(timeSec, frameIdx)` fonksiyonlarını sunar; çıktı tuvali `window.__gsCanvas` veya `#gl-canvas` üzerinden okunur.
- Parametrik/tekrarlı kullanımlarda `--config <ayar.json>` ile ayar enjekte edilebilir.
- Tek komutla hem MP4 hem de 2x2 görsel kontrol sayfası üretilir:
  ```bash
  node tools/render_webcodecs.mjs --html <sahne.html> --out <cikti.mp4> --sheet <2x2.png> --fps 30 --duration 9
  ```
- **Süre bildirimi:** Kullanıcıya yalnızca ham render süresini değil, kurulum/kodlama/kontrol dahil **toplam bekleme süresini (`dk:sn`)** dürüstçe bildir.
- **Bağımlılık kuralı:** `node_modules` kesinlikle Google Drive klasörü içine kurulmaz; yerel SSD'de tutulur.

## 4. Yüksek Kalite 3D Akışı (`Blender CLI`)

- Blender komut satırından (`blender -b --factory-startup -P <betik.py>`) çalıştırılır; `pip install bpy` bağımlılığı kurulmaz.
- **Önce tek/4 kare önizleme, sonra tam render:** Kör kodla tam animasyon render'ına girilmez. Önizleme kareleri gözle doğrulanmadan 200+ karelik tam render başlatılmaz.
- **Renk yönetimi:** `AgX` (mümkünse `AgX - Medium High Contrast`) kullanılır.
- **EEVEE şeffaflık notu (Blender 4.2+ / 5.x):** İç içe geçen şeffaf yüzeylerde nesne sıralama hatasını önlemek için yüzey üstü şeffaf katmanlarda `DITHERED`, pürüzsüz dış atmosfer/bulut katmanlarında `use_backface_culling = True` ile `BLENDED` kullanılır.
- **Hız profili notu:** EEVEE'de `use_raytracing = False`, düşük TAA örneği ve doğrudan video çıkışı hızı artırır ancak Cycles'a kıyasla belirgin kalite düşüşü yaratabilir; yüksek kalite gerektiğinde doğrudan Cycles (GPU OptiX) tercih edilir.

## 5. Varlık ve Kalite İlkeleri

- Sıfırdan basit geometrilerle karmaşık gerçek dünya objesi/yüzeyi taklit etmeye çalışmak yerine ücretsiz ve telifsiz (**CC0 / kamu malı**) kaynaklardan yararlanılır: **Poly Haven API** (PBR dokular, HDRI, `.glb` modeller), **ambientCG**, **NASA 3D**, **Smithsonian 3D**, **Quaternius**.
- Büyük 8K/16K ortam görselleri WebGL sahnesine yüklenmeden önce 2K (`2048x1024`) boyutuna indirgenir.
- Final çıktı kullanıcıya sunulmadan önce gömülü 2x2 önizleme görseli (veya `tools/critic_pack.py`) mutlaka gözle kontrol edilir; teknik veya görsel hata gizlenmez.
