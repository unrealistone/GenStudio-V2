# Marka Profili — Sahi

## 1. Kimlik, Kanallar ve Kapsam
- **Çatı Marka:** Sahi — çağdaş, olgun, kiç olmayan Türk editoryal medya platformu.
- **Öncelikli Kanal — Sahi Teknoloji:** Yapay zekâ ve gündelik tüketici elektroniği (Apple, Samsung, Xiaomi, BYD, Tesla vb.). Uzay/astronomi gibi kanal dışı konular seçilmez.
- **Diğer Kanallar:** Gündem, Belgesel (ve gerektiğinde Spor).
- **Hedef Kitle:** Görsel kalitesi yüksek, yalın, zeki ve akıcı anlatım bekleyen izleyici.
- **Varsayılan Formatlar:** Öncelikle 9:16 `1080x1920` (30/60fps) dikey editoryal video; proje brifine göre 16:9 `1920x1080`.

## 2. Görsel Kimlik (Sabit Çekirdek + Konuya Göre Esneme)
- **Sabit Sahi Çekirdeği (her videoda korunur):**
  - **Resmi Logo:** `brands/sahi/assets/sahi-logo-v2.svg` (Drive'daki onaylı v2 orijinalinin birebir kopyası; üretimde `sahi-logo-v2-siyah-1200.png` kullanılır) (kalın yüksek kontrastlı serif + 45° baklava nokta). Her kareye filigran gibi basılmaz; mevcut birleştirme işlemi kısa kapanış imzasını gerçek kareye işler ve kodlanmış videoda doğrular.
  - **Hissiyat (Kiç olmadan yerel karakter):** Ramazan/TRT nostaljisi, kubbe/hilal/tezhip veya birebir kilim/çini motif kopyası **kesinlikle yasaktır.** Yerel ve özgün kimlik; sıcak taş/kireç (`#F2EDE4`) + mat bazalt (`#141311`) gibi olgun malzeme paleti, keskin tipografi hiyerarşisi (`Fraunces` + `Archivo`), logodaki 45° baklava/kesik köşe mimari ipucu ve abartısız Türkçe anlatım ritmiyle kurulur.
  - **Gerçeklik ilkesi:** Gerçek bir tüketici ürünü veya güncel haber anlatılırken **AI ile uydurma ürün görseli üretilmez**; resmi basın/lansman görüntüleri veya gerçek ürün klipleri kullanılır.
- **Konuya Göre Esneyen Kısım:** Her videonun kendi hikâyesine göre görsel atmosferi, yardımcı vurgu rengi, sahne kompozisyonu ve anlatım/motor tekniği (gerçek klip, 3D, şematik, hareketli veri, harita, kinetik tipografi) esner; önceki videonun slayt kalıbı birebir kopyalanmaz.
- **3 Katmanlı Renk Sistemi (`genstudio-color`):** Sahi videolarında renk elle uydurulmaz; sahne yazımından önce `tools/color_palette.py` ile `color_script.json` + `palette.css` üretilir ve `tools/color_check.py` ile otomatik denetlenir (`.agents/skills/genstudio-color/SKILL.md`):
  1. **Katman 1 (Sabit Sahi DNA'sı):** Mat bazalt (`#141311`), sıcak taş (`#F2EDE4` / başlık `#E6E0D5`) ve nötr yüzeyler.
  2. **Katman 2 (Kanal / Alan Tonu):** `tech`, `news`, `doc`, `finance`, `sports`, `science`, `culture`, `general` alan profilleri ve duygu (`--mood`) ayarı.
  3. **Katman 3 (Bölüm ve Sahne Akışı):** Gerekirse videodaki gerçek ana görselden (`--extract-from` / `--subject-hex`) çekilen vurgu rengi, sahne rolleri (`data-beat="hook|context|tension|data|quote|resolution|outro"`), altyazı vurgu rengi (`subtitle_colors`) ve gerçek görüntü tonu (`footage_grade`).
- **Görsel Stil Kiti (`sahi-style`):** Sabit kopyalanacak HTML şablonu **tutulmaz** (önceki şablonlar kaldırıldı). Her yeni oturumda ajan önce `brands/sahi/references/` içindeki tam çözünürlüklü referans görsellere (`ref_01`–`ref_37`) **bizzat bakarak** (kopyalamadan, yalnız ritim/boşluk/tipografi/ışık-gölge referansı olarak) konuya özgü tasarım kurar. Ortak temel stiller `brands/sahi/style-kit/sahi-base.css` içindedir.
- **Yerel Foundry Tipografi Sistemi (`genstudio-typography`):** Google Fonts yerine `brands/sahi/fonts/` altındaki 12/12 Türkçe doğrulamalı yerel foundry fontları kullanılır (`tools/type_system.py` + `tools/type_check.py`, `.agents/skills/genstudio-typography/SKILL.md`). Sabit 3 çekirdek: **`GT Sectra`** (başlık serifi) + **`Aeonik`** *(tam Türkçe eklendiğinde `Söhne`)* (sans) + **`GT Pressura Mono`** (veri/belge); konuya/duyguya göre video başına maks. 1 konuk font (`PP Formula Condensed`, `Trajan Pro 3`, `Optima Nova LT Pro`, `Futura PT`, `FF DIN`).
- **Canvas & Hareket Sistemi (`sahi-canvas`):** Hareket araçları (kesik yarık, harf içi portre maskesi + fırça şeridi, araştırmacı masaüstü kamera gezintisi + el çizimi diyagram, sürekli taşıyıcı şerit, heykelsi kapanış) `brands/sahi/canvas-kit/sahi-canvas-kit.js` içinde fonksiyon olarak tutulur. `brands/sahi/` içinde bitmiş HTML örneği **tutulmaz** (kopyalama/tekrar tuzağını önlemek için).
- **Kopyalamadan Esinlenme Yöntemi (2 Aşama):**
  1. **Yön belirleme:** Önce yalnız `brands/sahi/references/` içindeki tam çözünürlüklü referans görsellere (`ref_01`–`ref_37`) bak; bunlardan kopyalamak yerine **yalnız o videonun konusuna özgü 2–3 farklı kısa görsel yön** çıkar (renk, Türkçe font karakteri, boşluk, ışık-gölge, kamera/kurgu ritmi) ve en uygununu seç.
  2. **Üretim:** Bitmiş bir HTML örneği görmeden, seçtiğin yönü **sıfırdan** ham araçlarla (`color_palette.py`, `type_system.py`, `sahi-base.css`, `sahi-canvas-kit.js`) kur.
  3. **Sahi kurgusu:** 7 ayrı kopuk slayt (`01.html…07.html`) yerine **tek kesintisiz Canvas/GiveMotion akışı** veya gerçek hareketli `<video>` (`object-fit: cover`) kurgusu kullan.
  4. **Gözle kontrol:** Bulanık alt/üst bar, siyah letterbox şeridi, hikâye/sinema videosunda gereksiz bar chart, kesik Türkçe aksan veya kopya slayt **yasaktır**.

## 3. Zorunlu Görsel Kalite Tabanı (Tüm Ajanlar İçin Bağlayıcı)
Hangi model veya araç kullanılırsa kullanılsın (Claude, Codex, Antigravity vb.), Sahi için üretilen her videoda şu görsel taban zorunludur:

1. **Birebir anlatım–görsel eşleşmesi:** Her cümle veya anlam birimi, o anda söylenen zaman, mekân, ışık, ölçek ve nesne karşılığıyla doğrudan örtüşür. Eldeki bir arşiv fotoğrafı veya klip sırf hazır diye ilgisiz bir cümleye konmaz; kliplerin başındaki/sonundaki anlatımla çelişen kareler kırpılır.
2. **AI slayt şablonu yasağı:** Tam ekran sabit görsel + dev sayı + küçük teknik üst etiket + altta altyazı kalıbı arka arkaya dizilmez. Aynı karede birbiriyle yarışan çoklu metin blokları yerine her anda tek bir baskın odak noktası seçilir.
3. **Gerçek görüntü ve motion dengesi:** Gerçek görüntünün/arşivin tek başına güçlü olduğu anlarda ekran grafikle boğulmaz; soyut, sayısal veya mekanik kavramlarda ise anlamı ilk bakışta veren yalın ve zeki görsel karşılaştırmalar kurulur.
4. **Hareket sürekliliği ve kadraj çeşitliliği:** Sahneler kopuk slayt kesmeleri gibi değil; çıkış ve giriş hareketleri aynı eksen/yönde, hareket ortasında (gerektiğinde hız-bağlı seçici motion blur ile) bağlanır. Tekdüze tam ekran yerine açık–koyu yüzey geçişleri, bölünmüş kadrajlar ve tipografi–obje derinliği (ön plan kesimleri veya 3B nesneler) anlatıma hizmet edecek şekilde bilinçli kullanılır.
5. **Kompozisyon ve nefes alanı:** Çerçevenin en az %30–40'ı temiz boşluk veya sakin zemin olarak bırakılır; bilinçli asimetri ve güçlü tipografik hiyerarşi kurulur.
6. **Kültürel ve sinematik atmosfer:** Konuya özgü atmosfer klişe süsleme veya yapay motiflerle değil; ışık-gölge, negatif alan, tempo ve kadraj disipliniyle hissettirilir.
7. **Ses ritmiyle görsel doğrulama:** Tasarım ve hareket hızı yalnız sessiz karelerden değil, aktif ses/anlatım ritmiyle birlikte oynatılarak harf aralığı, nesne çakışması, geçiş zamanlaması ve cümle–görsel uyumu üzerinden doğrulanır.

## 4. Geçici Seslendirme Profili (Yeni Temiz Ses Kaydı Alınana Kadar)
> **Durum: GEÇİCİ.** Bu bölüm kalıcı marka kuralı değildir. Kullanıcı daha kaliteli bir mikrofonla yeni ses kaydı / klon alana kadar Sahi videolarında geçici varsayılan olarak uygulanır; yeni kayıt alındığında bu bölüm güncellenir veya kaldırılır.

- **Ses klonu ve API:** Gemini `gemini-3.8-flash-tts` + `voice_gemv7je3ywc2`, `POST https://generativelanguage.googleapis.com/v1beta/interactions` (`input[]` içinde `type: "user_input"` `step_list` şeması, `max_output_tokens: 4096`, `response_format: {"type": "audio"}`, `store: false`; anahtar `tools/env_loader.py` ile Drive `GenStudio/.env` dosyasından okunur). Ücret onayı sorulmaz; bulutta anahtar yoksa çağrı Modal köprüsünden yapılır.
- **Metin sarımı ve kesim:** Baş ve sona kısa yardımcı cümle + `<short pause>` eklenip tamamı tek çağrıda okutulur; stil yönergesi metne değil yalnızca `speech_metadata.style` alanına yazılır. Yardımcı cümleler `-100 dB` RMS sessizlik tabanından kesilir (`15–25 ms` fade); ses hızlandırılmaz, video klonun doğal temposuna oturtulur.
- **Geçici düşük-mikrofon ön işleme ve master (tek sabit komut):**
  `python tools/voice_pipeline.py --raw <trimmed.wav> --out <vo_clean.wav> --music <bgm> --duration <sn> --master <master_48k.wav> --report <audio/voice_report.json>`
  Bu araç ham kaydın gerçek LUFS ve sessizlik tabanını (`p10`/`p25`) dinamik ölçerek `afftdn` ve `agate` eşiklerini otomatik uyarlar, dip gürültüsü `-65 dB` üstündeyse işlemi durdurur ve `tools/audio_master.py` ile `48 kHz` stereo `-14.0 LUFS` master üretir. Teslim öncesi sesin temizliği doğrulandıktan sonra kurguya alınır.

## 4b. Anlatım Tonu (Sahi Teknoloji) — TASLAK
> Kalıp, şablon veya örnek metin değildir; her haber kendi akışıyla anlatılır. Giriş, bağlantı ve kapanış habere göre değişir.

Anlatan, haberi okuyup anlamış ve karşısındakine kendi sözleriyle aktaran biridir. Dil gündelik Türkçedir ama bir medya kanalıdır, arkadaş muhabbeti kadar salaş olmaz. Konuyu hiç bilmeyen biri tek dinleyişte ne olduğunu anlamalıdır.

Kullanıcının onayladığı ve reddettiği gerçek metinler, kendi sözleriyle sebepleri: [anlatim-ornekleri.md](anlatim-ornekleri.md). Metin yazımı `.agents/skills/genstudio-script/SKILL.md` yolundan geçer.

## 5. Referans ve Bilgi Kaynakları
- **GenStudio üretim kuralları:** `.agents/skills/genstudio-motion-craft/SKILL.md`, `.agents/skills/genstudio-visuals/SKILL.md`, `.agents/skills/genstudio-audio-edit/SKILL.md` ve `.agents/skills/genstudio-critic/SKILL.md`
- **Uzmanlık notları (AI Brain):** `wiki/Video Üretimi/Motion Graphics/Dikey editoryal video tasarımı ve görsel-anlatım eşleşmesi.md` ve `wiki/Video Üretimi/Ses Tasarımı/Doğal Türkçe bulut seslendirme ve telaffuz doğrulaması.md` (karar desteği; proje bazlı kararlar ilgili Drive proje klasöründeki `PROJECT.md` içinde tutulur)
- **Referans kullanımı:** Dış referans videolardan renk, font veya görsel motif kopyalanmaz; yalnızca ağırlıklı hareket eğrileri, geçiş mantığı, ritim ve boşluk disiplini alınır.

## 6. Kesin Yasaklar ("Asla Yapma" Listesi)
- Aynı slayt iskeletini (fotoğraf + büyük rakam + küçük üst etiket) tüm videoya tekrarlamak
- Konuşulan cümleyle çelişen veya sırf dolgu olsun diye konmuş ilgisiz stok/arşiv görüntüsü
- Gerçek varlık yerine ilkel geometrik çizimler veya düşük çözünürlüklü büyütülmüş görseller
- Boş yuvarlak kartlar, gereksiz neon parlamalar, mor-mavi yapay zekâ gradyanları, cam efekti
- Düz sabit hızlı (`linear`) girişler, ruhsuz `opacity` açılışları ve kopuk sahne geçişleri
- Önceki bir Sahi videosunun stilini/şablonunu bambaşka bir konuya birebir kopyalamak
